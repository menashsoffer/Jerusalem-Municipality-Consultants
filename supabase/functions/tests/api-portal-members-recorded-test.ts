import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  SUPPLIER_ACCOUNT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay, steadyIds } from './golden-support.ts';

const newId = steadyIds('4c100000');
replayDay('api-portal-members');

// portal_members, portal_invite_member, portal_cancel_invite and portal_remove_member against
// the /api/portal/members routes, for every role and two suppliers. Deleted with the old
// functions after the site switch.

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const ROLES = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };
const TABLES = [
  `select supplier_id, email, role, expires_at > now() as open from public.supplier_invites`,
  `select supplier_id, role, status, decided_by, decided_at is not null as decided,
    decision_note from public.supplier_accounts`,
];

describe('portal members routes answer as the SQL functions did', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    p = recorded('api-portal-members', parity(h, TABLES, '/portal/members'));
  });
  after(async () => {
    await h.close();
  });

  const invite = (supplier: string, email: string, role?: string) =>
    JSON.stringify({ supplier_id: supplier, email, role });
  const oldInvite = (user: string, ...rest: [supplier: string, email: string, role?: string]) =>
    p.old(user, 'select public.portal_invite_member($1::jsonb) as v', [invite(...rest)]);
  // A new invite id differs per run, and a void function answers an empty text, a route 204.
  const kind = (answer: unknown) => {
    if (typeof answer === 'object' && answer !== null && 'invite_id' in answer) return 'id';
    if (typeof answer === 'string' && /^([0-9a-f-]{36}|id-\d+)$/u.test(answer)) return 'id';
    return answer === '' ? 'ok' : answer;
  };
  async function insertInvite(supplier: string, email: string, role = 'member') {
    const { rows } = await h.pg.query<{ id: string }>(
      'insert into public.supplier_invites (supplier_id, email, role) values ($1, $2, $3) returning id',
      [supplier, email, role],
    );
    return rows[0]?.id ?? '';
  }
  async function colleague(supplier: string, role = 'member') {
    const id = newId();
    await h.pg.query('insert into auth.users (id) values ($1)', [id]);
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_accounts (user_id, supplier_id, role, status, method, decided_at)
       values ($1, $2, $3, 'active', 'invite', now()) returning id`,
      [id, supplier, role],
    );
    return rows[0]?.id ?? '';
  }

  it('lists the people and open invites the same for every role', async () => {
    await insertInvite(SUPPLIER, 'listed@example.test');
    for (const [role, user] of Object.entries(ROLES)) {
      const before = await p.old(user, 'select public.portal_members($1) as v', [SUPPLIER]);
      const after = await p.route(user, '', { supplier_id: SUPPLIER });
      assert.deepEqual(after, before, role);
    }
    const mine = (await p.route(PEOPLE.owner, '', { supplier_id: SUPPLIER })).answer as {
      members: { is_me: boolean }[];
      invites: unknown[];
    };
    assert.equal(mine.members.length, 1);
    assert.equal(mine.members[0]?.is_me, true);
    assert.equal(mine.invites.length, 1);
    assert.equal((await p.route(PEOPLE.otherOwner, '', { supplier_id: SUPPLIER })).answer, '42501');
  });

  it('invites the same for every role, and an owner sees only their supplier', async () => {
    for (const [role, user] of Object.entries(ROLES)) {
      for (const supplier of [SUPPLIER, OTHER_SUPPLIER]) {
        const email = `${role}-new@example.test`;
        const before = await oldInvite(user, supplier, email, 'member');
        const after = await p.route(user, '/invite', JSON.parse(invite(supplier, email, 'member')));
        assert.deepEqual(
          { ...after, answer: kind(after.answer) },
          { ...before, answer: kind(before.answer) },
          `${role} ${supplier}`,
        );
      }
    }
  });

  it('answers the same refusals and dedupes an open invite', async () => {
    const cases: [string, string, string, string | undefined][] = [
      ['bad role', SUPPLIER, 'a@example.test', 'admin'],
      ['bad email', SUPPLIER, 'nope', 'member'],
      ['long email', SUPPLIER, `${'a'.repeat(250)}@x.co`, 'member'],
      ['malformed supplier', 'not-a-uuid', 'a@example.test', 'member'],
      ['unknown supplier', MISSING, 'a@example.test', 'member'],
      ['default role', SUPPLIER, 'Default@Example.test', undefined],
    ];
    for (const [name, supplier, email, role] of cases) {
      const before = await oldInvite(PEOPLE.owner, supplier, email, role);
      const body = { supplier_id: supplier, email, ...(role === undefined ? {} : { role }) };
      const after = await p.route(PEOPLE.owner, '/invite', body);
      assert.deepEqual(
        { ...after, answer: kind(after.answer) },
        { ...before, answer: kind(before.answer) },
        name,
      );
    }
    const first = await insertInvite(SUPPLIER, 'again@example.test');
    const before = await oldInvite(PEOPLE.owner, SUPPLIER, 'AGAIN@example.test', 'owner');
    const after = await p.route(PEOPLE.owner, '/invite', {
      supplier_id: SUPPLIER,
      email: 'AGAIN@example.test',
      role: 'owner',
    });
    assert.deepEqual(after, { ...before, answer: { invite_id: before.answer } });
    // Read raw: a recorded answer numbers its ids (golden-support.ts, stable()).
    const again = await h.request('/portal/members/invite', await h.token(PEOPLE.owner), {
      method: 'POST',
      body: JSON.stringify({ supplier_id: SUPPLIER, email: 'again@example.test', role: 'owner' }),
    });
    assert.deepEqual(await again.json(), { invite_id: first });
  });

  it('stops the 21st new invite of a day but not a repeated one', async () => {
    const owner = await colleague(SUPPLIER, 'owner');
    const { rows } = await h.pg.query<{ user_id: string }>(
      'select user_id from public.supplier_accounts where id = $1',
      [owner],
    );
    const user = rows[0]?.user_id ?? '';
    for (let i = 0; i < 20; i++) {
      await p.route(user, '/invite', {
        supplier_id: SUPPLIER,
        email: `q${String(i)}@example.test`,
      });
    }
    const repeat = await p.route(user, '/invite', {
      supplier_id: SUPPLIER,
      email: 'q0@example.test',
    });
    assert.equal(kind(repeat.answer), 'id');
    const over = await p.route(user, '/invite', {
      supplier_id: SUPPLIER,
      email: 'q21@example.test',
    });
    assert.equal(over.answer, 'reason:too_many_attempts');
    const response = await h.request('/portal/members/invite', await h.token(user), {
      method: 'POST',
      body: JSON.stringify({ supplier_id: SUPPLIER, email: 'q22@example.test' }),
    });
    assert.equal(response.status, 429);
  });

  it('cancels an invite the same way, and repeats answer already_decided', async () => {
    const open = await insertInvite(SUPPLIER, 'cancel@example.test');
    const expired = await insertInvite(SUPPLIER, 'expired@example.test');
    await h.pg.query(
      "update public.supplier_invites set expires_at = now() - interval '1 day' where id = $1",
      [expired],
    );
    for (const [role, user] of Object.entries(ROLES)) {
      for (const id of [open, expired, MISSING]) {
        const before = await p.old(user, 'select public.portal_cancel_invite($1::uuid) as v', [id]);
        const after = await p.route(user, '/cancel-invite', { invite_id: id });
        assert.deepEqual(
          { ...after, answer: kind(after.answer) },
          { ...before, answer: kind(before.answer) },
          `${role} ${id}`,
        );
      }
    }
    // The loop above cancelled `open` for real (the route commits): it is gone and stays gone.
    const listed = (await p.route(PEOPLE.owner, '', { supplier_id: SUPPLIER })).answer as {
      invites: { id: string }[];
    };
    assert.equal(
      listed.invites.some((i) => i.id === open),
      false,
    );
    assert.equal(
      (await p.route(PEOPLE.owner, '/cancel-invite', { invite_id: open })).answer,
      'reason:already_decided',
    );
    const fresh = await insertInvite(SUPPLIER, 'fresh@example.test');
    assert.equal(
      (await p.route(PEOPLE.owner, '/cancel-invite', { invite_id: fresh })).answer,
      'ok',
    );
  });

  it('removes a person the same way, never the last owner', async () => {
    // Earlier cases added a second owner; leave PEOPLE.owner the only one.
    await h.pg.query(
      `update public.supplier_accounts set status = 'revoked', decision_note = 'test setup'
       where supplier_id = $1 and role = 'owner' and status = 'active' and user_id <> $2`,
      [SUPPLIER, PEOPLE.owner],
    );
    const mate = await colleague(SUPPLIER);
    const other = await colleague(OTHER_SUPPLIER);
    const { rows } = await h.pg.query<{ id: string }>(
      'select id from public.supplier_accounts where user_id = $1',
      [PEOPLE.owner],
    );
    const self = rows[0]?.id ?? '';
    for (const [role, user] of Object.entries(ROLES)) {
      for (const id of [mate, other, self, MISSING]) {
        const before = await p.old(user, 'select public.portal_remove_member($1::uuid) as v', [id]);
        const after = await p.route(user, '/remove', { account_id: id });
        assert.deepEqual(
          { ...after, answer: kind(after.answer) },
          { ...before, answer: kind(before.answer) },
          `${role} ${id}`,
        );
      }
    }
    assert.equal((await p.route(PEOPLE.owner, '/remove', { account_id: self })).answer, '22023');
    // The loop removed `mate` for real (the route commits) and never the other supplier's person.
    const { rows: done } = await h.pg.query<{ status: string; note: string; by: string }>(
      'select status, decision_note as note, decided_by as by from public.supplier_accounts where id = $1',
      [mate],
    );
    assert.deepEqual(done[0], {
      status: 'revoked',
      note: 'הוסר בידי מורשה של הספק',
      by: PEOPLE.owner,
    });
    assert.equal(
      (await p.route(PEOPLE.owner, '/remove', { account_id: mate })).answer,
      'reason:already_decided',
    );
  });

  it('refuses extra fields, a non-UUID id and a missing token', async () => {
    const token = await h.token(PEOPLE.owner);
    const post = (path: string, body: unknown) =>
      h.request(`/portal/members${path}`, token, { method: 'POST', body: JSON.stringify(body) });
    assert.equal((await post('/cancel-invite', { invite_id: 'x' })).status, 400);
    assert.equal((await post('/remove', { account_id: 'x' })).status, 400);
    assert.equal((await post('/remove', { account_id: MISSING, extra: 1 })).status, 400);
    assert.equal((await post('', { supplier_id: SUPPLIER, extra: 1 })).status, 400);
    const bare = await h.request('/portal/members', undefined, {
      method: 'POST',
      body: JSON.stringify({ supplier_id: SUPPLIER }),
    });
    assert.equal(bare.status, 401);
  });
});
