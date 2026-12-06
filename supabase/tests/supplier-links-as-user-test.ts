// Supplier invites and link decisions written straight to the tables as the signed-in user,
// as the api function does (#339): the policies, column grants and triggers carry the rules the
// old security definer functions kept.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { PEOPLE, RETIRED_SUPPLIER, SUPPLIER_DOCUMENT_FIXTURE } from './supplier-account-fixture.ts';

describe('supplier links written as the user', () => {
  let db: PGlite;
  const run = <T>(user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const invite = (user: string, supplier: string, email: string) =>
    run<{ id: string; email: string; created_by: string }>(
      user,
      'insert into public.supplier_invites (supplier_id, email) values ($1, $2) returning *',
      [supplier, email],
    );
  const setStatus = (user: string, id: string, [status, note]: [string, string | null]) =>
    run(
      user,
      'update public.supplier_accounts set status = $2, decision_note = $3 where id = $1 returning *',
      [id, status, note],
    );
  const account = async (person: string) => {
    const { rows } = await db.query<{ id: string }>(
      'select id from public.supplier_accounts where user_id = $1',
      [person],
    );
    return rows[0]?.id ?? '';
  };

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_DOCUMENT_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('lets an editor or unit manager invite to an email the supplier has', async () => {
    for (const user of [USERS.editor, USERS.manager]) {
      const { rows } = await invite(user, SUPPLIER, '  Office@Example.co.il ');
      const saved = rows.map(({ email, created_by }) => ({ email, created_by }));
      assert.deepEqual(saved, [{ email: 'office@example.co.il', created_by: user }]);
    }
  });

  it('refuses every other role', async () => {
    // An admin holds every role, as for invite_supplier_account. An owner of this supplier may
    // invite since #409 (portal-members-as-user-test.ts); an owner of another supplier may not.
    const others = [USERS.viewer, USERS.auditor, USERS.pending, PEOPLE.otherOwner];
    for (const user of others) {
      await assert.rejects(invite(user, SUPPLIER, 'office@example.co.il'), { code: '42501' });
    }
  });

  it('refuses an inactive or unknown supplier and an unknown email', async () => {
    const missing = '40000000-0000-0000-0000-0000000000ff';
    for (const supplier of [RETIRED_SUPPLIER, missing]) {
      await assert.rejects(invite(USERS.editor, supplier, 'closed@example.co.il'), {
        message: 'reason:supplier_unavailable',
      });
    }
    await assert.rejects(invite(USERS.editor, SUPPLIER, 'other@example.co.il'), {
      message: 'reason:invite_email_unknown',
    });
  });

  it('refuses an invite that sets what the server decides, or from anon', async () => {
    // The role column is open since #409 (owners choose it); staff still always invite an owner.
    const asked = await run<{ role: string }>(
      USERS.editor,
      `insert into public.supplier_invites (supplier_id, email, role)
      values ('${SUPPLIER}', 'office@example.co.il', 'member') returning role`,
    );
    assert.equal(asked.rows[0]?.role, 'owner');
    await assert.rejects(
      run(
        USERS.editor,
        `insert into public.supplier_invites (supplier_id, email, accepted_at)
        values ('${SUPPLIER}', 'office@example.co.il', now())`,
      ),
      /permission denied/u,
    );
    await assert.rejects(
      as(db, null, () =>
        db.exec(`insert into public.supplier_invites (supplier_id, email)
          values ('${SUPPLIER}', 'office@example.co.il')`),
      ),
      /permission denied|row-level security|Not authorized/u,
    );
  });

  it('lets an admin approve a waiting link and stamps the decision', async () => {
    const id = await account(PEOPLE.waiting);
    const { rows } = await setStatus(USERS.admin, id, ['active', '  בדוק  ']);
    const saved = (rows as Record<string, unknown>[]).map(
      ({ status, decided_by, decision_note }) => ({ status, decided_by, decision_note }),
    );
    assert.deepEqual(saved, [{ status: 'active', decided_by: USERS.admin, decision_note: 'בדוק' }]);
  });

  it('needs a reason to reject or revoke, and moves only from the allowed states', async () => {
    const id = await account(PEOPLE.owner);
    await assert.rejects(setStatus(USERS.admin, id, ['revoked', ' x ']), {
      message: 'reason:reason_required',
    });
    await assert.rejects(setStatus(USERS.admin, id, ['pending', null]), { code: '42501' });
    const { rows } = await setStatus(USERS.admin, id, ['revoked', 'לא שייך']);
    assert.equal(rows.length, 1);
    // A revoked link is out of reach: the policy hides it.
    assert.equal((await setStatus(USERS.admin, id, ['active', null])).rows.length, 0);
  });

  it('leaves a link to an admin alone, and a column outside the grant', async () => {
    const id = await account(PEOPLE.otherOwner);
    // An owner may remove people of their own supplier since #409 (portal-members-as-user-test).
    for (const user of [USERS.editor, USERS.manager, USERS.viewer, PEOPLE.owner]) {
      assert.equal((await setStatus(user, id, ['revoked', 'ניסיון'])).rows.length, 0, user);
    }
    await assert.rejects(
      run(USERS.admin, `update public.supplier_accounts set role = 'member' where id = $1`, [id]),
      /permission denied/u,
    );
    await assert.rejects(
      run(
        PEOPLE.otherOwner,
        `insert into public.supplier_accounts
        (user_id, supplier_id, role, method) values ($1, $2, 'owner', 'email_match')`,
        [PEOPLE.otherOwner, SUPPLIER],
      ),
      /permission denied/u,
    );
  });
});
