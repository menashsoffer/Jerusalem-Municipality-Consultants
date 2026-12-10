// "המשתמשים שלנו" (supplier-portal spec 6.8): an owner invites and removes the supplier's
// people, a member cannot, and the last owner always stays.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER } from './access-fixture.ts';
import { OTHER_SUPPLIER, PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { portalMe, portalPost } from './portal-calls.ts';

type Row = Record<string, unknown>;

// A refused address or last owner (22023 in SQL) reaches the route as 22023 without its text.
const REFUSED = { code: '22023', message: 'Request refused' };

const COLLEAGUE = '10000000-0000-0000-0000-0000000000b1';

/** Answers the invite id, as portal_invite_member did. */
async function invite(db: PGlite, email: string, more: { role?: string; supplier?: string } = {}) {
  const body = { supplier_id: more.supplier ?? SUPPLIER, email, role: more.role ?? 'member' };
  return (await portalPost(db, '/members/invite', body)).invite_id;
}

const members = (db: PGlite) => portalPost(db, '/members', { supplier_id: SUPPLIER });

async function accountOf(db: PGlite, user: string) {
  const { rows } = await db.query<{ id: string; status: string; decision_note: string | null }>(
    'select id, status, decision_note from public.supplier_accounts where user_id = $1',
    [user],
  );
  const [row = { id: '', status: '', decision_note: null }] = rows;
  return row;
}

describe('supplier members', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
    await db.exec(`insert into auth.users (id) values ('${COLLEAGUE}');
      insert into public.portal_people (user_id, first_name, last_name)
        values ('${COLLEAGUE}', 'נועה', 'בר');`);
  });
  after(async () => {
    await db.close();
  });

  it('lets an owner invite any address once, and refuses everyone else', async () => {
    const email = `${COLLEAGUE}@example.test`;
    const first = await as(db, PEOPLE.owner, () => invite(db, ` ${email.toUpperCase()} `));
    const again = await as(db, PEOPLE.owner, () => invite(db, email, { role: 'owner' }));
    assert.equal(again, first, 'the open invite is reused, with the new role');
    await as(db, PEOPLE.owner, async () => {
      await assert.rejects(invite(db, 'not-an-email'), REFUSED);
      await assert.rejects(invite(db, 'a@b.co', { role: 'admin' }), /bad_choice/);
      await assert.rejects(invite(db, 'a@b.co', { supplier: OTHER_SUPPLIER }), /Not authorized/);
    });
    await as(db, PEOPLE.waiting, () =>
      assert.rejects(invite(db, 'a@b.co'), /Not authorized/, 'a waiting link is no owner'),
    );
    const listed = await as(db, PEOPLE.owner, () => members(db));
    assert.deepEqual(
      (listed.invites as Row[]).map((i) => [i.email, i.role]),
      [[email, 'owner']],
    );
  });

  it('links the invitee as soon as they accept with that email', async () => {
    await as(db, COLLEAGUE, async () => {
      const me = await portalMe(db);
      const [open = {}] = me.invites as Row[];
      await portalPost(db, '/invites/accept', { invite_id: open.id });
    });
    const listed = await as(db, PEOPLE.owner, () => members(db));
    assert.deepEqual(
      (listed.members as Row[]).map((m) => [m.first_name, m.role, m.is_me]),
      [
        ['דנה', 'owner', true],
        ['נועה', 'owner', false],
      ],
    );
    assert.deepEqual(listed.invites, []);
  });

  it('lets an owner withdraw an open invite', async () => {
    const id = await as(db, PEOPLE.owner, () => invite(db, 'later@example.co.il'));
    await as(db, PEOPLE.otherOwner, () =>
      assert.rejects(portalPost(db, '/members/cancel-invite', { invite_id: id }), /Not authorized/),
    );
    await as(db, PEOPLE.owner, async () => {
      await portalPost(db, '/members/cancel-invite', { invite_id: id });
      await assert.rejects(
        portalPost(db, '/members/cancel-invite', { invite_id: id }),
        /already_decided/,
      );
      assert.deepEqual((await members(db)).invites, []);
    });
  });

  it('removes a colleague, but never the last owner', async () => {
    const colleague = await accountOf(db, COLLEAGUE);
    const owner = await accountOf(db, PEOPLE.owner);
    await as(db, PEOPLE.otherOwner, () =>
      assert.rejects(
        portalPost(db, '/members/remove', { account_id: colleague.id }),
        /Not authorized/,
      ),
    );
    await as(db, PEOPLE.owner, () =>
      portalPost(db, '/members/remove', { account_id: colleague.id }),
    );
    const removed = await accountOf(db, COLLEAGUE);
    assert.equal(removed.status, 'revoked');
    assert.equal(removed.decision_note, 'הוסר בידי מורשה של הספק');
    await as(db, PEOPLE.owner, async () => {
      await assert.rejects(portalPost(db, '/members/remove', { account_id: owner.id }), REFUSED);
      await assert.rejects(
        portalPost(db, '/members/remove', { account_id: colleague.id }),
        /already_decided/,
      );
    });
  });

  it('lets a member see nothing of the list', async () => {
    await db.exec(`update public.supplier_accounts set status = 'active', role = 'member'
      where user_id = '${COLLEAGUE}'`);
    await as(db, COLLEAGUE, () => assert.rejects(members(db), /Not authorized/));
  });
});
