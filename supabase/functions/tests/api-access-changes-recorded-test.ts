import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-access-changes');

// The access change routes for every role and every kind of request, against what the dropped
// decide_access_change and cancel_access_change answered on identical rows (recorded()).

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const KINDS = ['add_role', 'add_admin', 'remove_role', 'move_unit', 'details'] as const;
type Kind = (typeof KINDS)[number];
type State = 'pending' | 'decided' | 'own' | 'missing';

const TABLES = [
  `select user_id, kind, role, unit_id, status, decided_by, decided_at is not null as decided,
    decision_note from public.access_change_requests`,
  `select user_id, first_name, unit_id, status from public.profiles`,
  `select user_id, role, unit_id, revoked_at is not null as revoked from public.role_grants`,
];

/** role, unit_id, grant_id and details of a request of the given kind. */
function fields(kind: Kind, grant: string | null): (string | null)[] {
  switch (kind) {
    case 'add_role':
      return ['editor', UNIT_2, null, null];
    case 'add_admin':
      return ['admin', null, null, null];
    case 'remove_role':
      return [null, null, grant, null];
    case 'move_unit':
      return [null, UNIT_2, null, null];
    case 'details':
      return [null, null, null, JSON.stringify({ first_name: 'חדש' })];
  }
}

describe('access routes answer as decide_access_change and cancel_access_change did', () => {
  let h: Harness;
  let people = 0;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    p = recorded('api-access-changes', parity(h, TABLES, '/access'));
  });
  after(async () => {
    await h.close();
  });

  /** A person with an active profile and a viewer grant in UNIT_1. */
  async function requester() {
    // Fixed ids, so the recorded rows keep their order on every run.
    const id = `4a000000-0000-0000-0000-${String(++people).padStart(12, '0')}`;
    await h.pg.query('insert into auth.users (id) values ($1)', [id]);
    await h.pg.query(
      `insert into public.profiles (user_id, first_name, last_name, email, job_title, unit_id,
        purpose, status, reviewed_at) values ($1, 'x', 'y', $2, 'z', $3, 'testing access',
        'active', now())`,
      [id, `${id}@example.test`, UNIT_1],
    );
    await h.pg.query(
      `insert into public.role_grants (user_id, role, unit_id) values ($1, 'viewer', $2)`,
      [id, UNIT_1],
    );
    return id;
  }

  /** A request of `kind` (waiting, or already decided) for `user`, replacing their open one. */
  async function ask(user: string, kind: Kind, decided = false) {
    const real = kind === 'add_admin' ? 'add_role' : kind;
    await h.pg.query(`delete from public.access_change_requests where user_id = $1 and kind = $2`, [
      user,
      real,
    ]);
    const grant = await h.pg.query<{ id: string }>(
      `select id from public.role_grants where user_id = $1 and revoked_at is null limit 1`,
      [user],
    );
    if (real === 'remove_role' && grant.rows.length === 0) return MISSING;
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.access_change_requests (user_id, kind, role, unit_id, grant_id, details,
        reason, status, decided_at) values ($1, $2, $3, $4, $5, $6, 'סיבה טובה מאוד',
        $7, case when $7 = 'approved' then now() end) returning id`,
      [user, real, ...fields(kind, grant.rows[0]?.id ?? null), decided ? 'approved' : 'pending'],
    );
    return rows[0]?.id ?? '';
  }

  async function target(user: string, kind: Kind, state: State) {
    if (state === 'missing') return MISSING;
    if (state === 'own') return ask(user, kind);
    return ask(await requester(), kind, state === 'decided');
  }

  const DECISIONS = [
    { approve: true, note: null },
    { approve: true, note: 'אושר' },
    { approve: false, note: 'לא מתאים' },
    { approve: false, note: null },
    { approve: false, note: ' x ' },
  ];

  it('decides a request the same way for every role', async () => {
    const states: State[] = ['pending', 'decided', 'own', 'missing'];
    const cases = KINDS.flatMap((kind) =>
      DECISIONS.flatMap((decision) => states.map((state) => ({ kind, decision, state }))),
    );
    for (const [role, user] of Object.entries(USERS)) {
      for (const { kind, decision, state } of cases) {
        const id = await target(user, kind, state);
        const label = `${role}, ${kind}, ${state}, ${JSON.stringify(decision)}`;
        const sql = 'select public.decide_access_change($1::uuid, $2, $3)';
        const before = await p.old(user, sql, [id, decision.approve, decision.note]);
        const after = await p.route(user, '/changes/decide', { request: id, ...decision });
        assert.deepEqual(after, before, label);
      }
    }
  });

  it('applies a removal of the last admin the same way', async () => {
    await h.pg.query(`delete from public.access_change_requests where kind = 'remove_role'`);
    const [grant] = (
      await h.pg.query<{ id: string }>(
        `select id from public.role_grants where role = 'admin' and revoked_at is null`,
      )
    ).rows;
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.access_change_requests (user_id, kind, grant_id, reason)
       values ($1, 'remove_role', $2, 'סיבה טובה מאוד') returning id`,
      [USERS.admin, grant?.id],
    );
    const decision = { request: rows[0]?.id ?? '', approve: true };
    for (const user of [USERS.manager, USERS.editor]) {
      const sql = 'select public.decide_access_change($1::uuid, $2)';
      const before = await p.old(user, sql, [decision.request, true]);
      assert.deepEqual(await p.route(user, '/changes/decide', decision), before, user);
    }
  });

  it('cancels a request the same way for every role', async () => {
    const states: State[] = ['own', 'pending', 'decided', 'missing'];
    for (const [role, user] of Object.entries(USERS)) {
      for (const state of states) {
        const id = await target(user, 'details', state);
        const before = await p.old(user, 'select public.cancel_access_change($1::uuid)', [id]);
        const after = await p.route(user, '/changes/cancel', { request: id });
        assert.deepEqual(after, before, `${role}, ${state}`);
      }
    }
  });
});
