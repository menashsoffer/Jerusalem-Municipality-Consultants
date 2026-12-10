import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-access');

// The access routes for every role, against what the dropped decide_profile, grant_role and
// revoke_role answered on identical rows (api-parity-support.ts, recorded()).

const MISSING = '41000000-0000-0000-0000-0000000000ff';
// A new grant's id: a uuid, or its stable() name in a recording.
const UUID = /^([0-9a-f-]{36}|id-\d+)$/u;

const TABLES = [
  `select user_id, status, reviewed_by, reviewed_at is not null as reviewed, review_note
    from public.profiles`,
  `select user_id, role, unit_id, revoked_at is not null as revoked, created_by
    from public.role_grants`,
];

describe('access routes answer as decide_profile, grant_role and revoke_role did', () => {
  let h: Harness;
  let people = 0;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    p = recorded('api-access', parity(h, TABLES, '/access'));
  });
  after(async () => {
    await h.close();
  });

  async function person(status: 'pending' | 'active', unit = UNIT_1) {
    // Fixed ids, so the recorded rows keep their order on every run.
    const id = `4a000000-0000-0000-0000-${String(++people).padStart(12, '0')}`;
    await h.pg.query('insert into auth.users (id) values ($1)', [id]);
    await h.pg.query(
      `insert into public.profiles (user_id, first_name, last_name, email, job_title, unit_id,
        purpose, status, reviewed_at) values ($1, 'x', 'y', $2, 'z', $3, 'testing access', $4,
        case when $4 = 'pending' then null else now() end)`,
      [id, `${id}@example.test`, unit, status],
    );
    return id;
  }
  async function grantOf(
    user: string,
    ...what: [role: string, unit: string | null, gone?: boolean]
  ) {
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.role_grants (user_id, role, unit_id, revoked_at)
       values ($1, $2, $3, case when $4 then now() end) returning id`,
      [user, what[0], what[1], what[2] ?? false],
    );
    return rows[0]?.id ?? '';
  }
  const normalised = (answer: unknown) =>
    typeof answer === 'string' && UUID.test(answer) ? 'ok' : answer;

  it('decides a profile the same way for every role', async () => {
    const decisions: [string | null, string | null][] = [
      ['active', null],
      ['active', ' בדוק '],
      ['rejected', 'לא מתאים'],
      ['rejected', null],
      ['rejected', ' x '],
      ['blocked', 'לא'],
      [null, null],
    ];
    const targets = ['pending', 'other unit', 'active', 'missing'] as const;
    for (const [role, user] of Object.entries(USERS)) {
      for (const [decision, note] of decisions) {
        for (const kind of targets) {
          const target =
            kind === 'missing'
              ? MISSING
              : await person(
                  kind === 'active' ? 'active' : 'pending',
                  kind === 'other unit' ? UNIT_2 : UNIT_1,
                );
          const sql = 'select public.decide_profile($1::uuid, $2, $3)';
          const before = await p.old(user, sql, [target, decision, note]);
          const after = await p.route(user, '/profiles/decide', { user: target, decision, note });
          const label = `${role}, ${kind}, ${String(decision)}, ${String(note)}`;
          assert.deepEqual(after, before, label);
        }
      }
    }
  });

  it('grants a role the same way for every role', async () => {
    const wanted: [string, string | null][] = [
      ['viewer', UNIT_1],
      ['editor', UNIT_1],
      ['viewer', UNIT_2],
      ['unit_manager', UNIT_1],
      ['admin', null],
      ['auditor', null],
      ['viewer', null],
      ['bogus', UNIT_1],
    ];
    for (const [role, user] of Object.entries(USERS)) {
      for (const [wantedRole, unit] of wanted) {
        for (const status of ['active', 'pending'] as const) {
          const target = await person(status);
          const sql = 'select public.grant_role($1::uuid, $2, $3::uuid) as v';
          const before = await p.old(user, sql, [target, wantedRole, unit]);
          const after = await p.route(user, '/grants', { user: target, role: wantedRole, unit });
          const label = `${role}, ${wantedRole}, ${String(unit)}, ${status}`;
          const { grant_id: id } = (after.answer as { grant_id?: string } | null) ?? {};
          assert.deepEqual(id ? 'ok' : after.answer, normalised(before.answer), label);
          assert.deepEqual(after.left, before.left, label);
        }
      }
    }
  });

  it('keeps the last admin the same way for every role', async () => {
    await h.pg.query(
      `update public.role_grants set revoked_at = now()
       where role = 'admin' and revoked_at is null and user_id <> $1`,
      [USERS.admin],
    );
    const { rows } = await h.pg.query<{ id: string }>(
      `select id from public.role_grants where role = 'admin' and revoked_at is null`,
    );
    assert.equal(rows.length, 1);
    for (const [role, user] of Object.entries(USERS)) {
      const grant = rows[0]?.id ?? '';
      const before = await p.old(user, 'select public.revoke_role($1::uuid)', [grant]);
      const after = await p.route(user, '/grants/revoke', { grant });
      assert.deepEqual(after, before, role);
    }
  });

  it('revokes a grant the same way for every role', async () => {
    const kinds = ['viewer', 'other unit', 'manager', 'admin', 'revoked', 'missing'] as const;
    for (const [role, user] of Object.entries(USERS)) {
      for (const kind of kinds) {
        const holder = await person('active');
        const grant = {
          viewer: () => grantOf(holder, 'viewer', UNIT_1),
          'other unit': () => grantOf(holder, 'viewer', UNIT_2),
          manager: () => grantOf(holder, 'unit_manager', UNIT_1),
          admin: () => grantOf(holder, 'admin', null),
          revoked: () => grantOf(holder, 'viewer', UNIT_1, true),
          missing: () => Promise.resolve(MISSING),
        }[kind]();
        const id = await grant;
        const before = await p.old(user, 'select public.revoke_role($1::uuid)', [id]);
        const after = await p.route(user, '/grants/revoke', { grant: id });
        assert.deepEqual(after, before, `${role}, ${kind}`);
      }
    }
  });
});
