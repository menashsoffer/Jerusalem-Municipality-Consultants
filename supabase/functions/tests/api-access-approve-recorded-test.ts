import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-access-approve');

// access/profiles/approve and access/changes/request for every role, against what
// approve_profile and request_access_change answered on identical rows (recorded()).

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const OFF_UNIT = '20000000-0000-0000-0000-0000000000ff';
// A new request's id: a uuid, or its stable() name in a recording.
const UUID = /^([0-9a-f-]{36}|id-\d+)$/u;
const normalised = (answer: unknown) =>
  typeof answer === 'string' && UUID.test(answer) ? 'ok' : answer;

const TABLES = [
  `select user_id, status, reviewed_by, reviewed_at is not null as reviewed, review_note,
    first_name, unit_id from public.profiles`,
  `select user_id, role, unit_id, revoked_at is not null as revoked from public.role_grants`,
  `select user_id, kind, role, unit_id, grant_id is not null as has_grant, details, reason,
    status, decided_by from public.access_change_requests`,
];

type Status = 'pending' | 'active' | 'blocked';

describe('access routes answer as approve_profile and request_access_change did', () => {
  let h: Harness;
  let people = 0;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    await h.pg.exec(`insert into public.org_units (id, name, kind, active, verified)
      values ('${OFF_UNIT}', 'סגור', 'administration', false, true)`);
    p = recorded('api-access-approve', parity(h, TABLES, '/access'));
  });
  after(async () => {
    await h.close();
  });

  /** A new person; fixed ids keep the recorded rows in order on every run. */
  async function person(status: Status, unit: string | null, role: string | null = null) {
    const id = `4b000000-0000-0000-0000-${String(++people).padStart(12, '0')}`;
    await h.pg.query('insert into auth.users (id) values ($1)', [id]);
    await h.pg.query(
      `insert into public.profiles (user_id, first_name, last_name, email, job_title, unit_id,
        purpose, status, reviewed_at) values ($1, 'x', 'y', $2, 'z', $3, 'testing access', $4,
        case when $4 = 'pending' then null else now() end)`,
      [id, `${id}@example.test`, unit, status],
    );
    if (role) {
      const grantUnit = ['admin', 'auditor'].includes(role) ? null : unit;
      await h.pg.query(
        'insert into public.role_grants (user_id, role, unit_id) values ($1,$2,$3)',
        [id, role, grantUnit],
      );
    }
    return id;
  }

  it('approves a profile with a role the same way for every role', async () => {
    const roles = ['viewer', 'editor', 'unit_manager', 'admin', 'auditor', 'boss'];
    const units = [null, UNIT_1, UNIT_2];
    const targets = ['unit 1', 'unit 2', 'active', 'missing'] as const;
    const cases = roles.flatMap((role) =>
      units.flatMap((unit) => targets.map((kind) => ({ role, unit, kind }))),
    );
    for (const [who, user] of Object.entries(USERS)) {
      for (const { role, unit, kind } of cases) {
        const target =
          kind === 'missing'
            ? MISSING
            : await person(
                kind === 'active' ? 'active' : 'pending',
                kind === 'unit 2' ? UNIT_2 : UNIT_1,
              );
        const sql = 'select public.approve_profile($1::uuid, $2, $3::uuid, null)';
        const before = await p.old(user, sql, [target, role, unit]);
        const after = await p.route(user, '/profiles/approve', { user: target, role, unit });
        assert.deepEqual(after, before, `${who}, ${role}, ${String(unit)}, ${kind}`);
      }
    }
  });

  it('keeps the decision note rule of approve_profile', async () => {
    const notes = [null, '', ' בדוק היטב ', 'x', 'א'.repeat(600)];
    for (const who of ['admin', 'manager'] as const) {
      for (const note of notes) {
        const target = await person('pending', UNIT_1);
        const sql = 'select public.approve_profile($1::uuid, $2, null, $3)';
        const before = await p.old(USERS[who], sql, [target, 'editor', note]);
        const body = { user: target, role: 'editor', note };
        const after = await p.route(USERS[who], '/profiles/approve', body);
        assert.deepEqual(after, before, `${who}, ${String(note)}`);
      }
    }
  });

  it('records a change request the same way for every kind of requester', async () => {
    const requesters: [string, Status, string | null][] = [
      ['admin', 'active', 'admin'],
      ['manager', 'active', 'unit_manager'],
      ['editor', 'active', 'editor'],
      ['viewer', 'active', 'viewer'],
      ['auditor', 'active', 'auditor'],
      ['pending', 'pending', null],
      ['blocked', 'blocked', 'viewer'],
    ];
    for (const [who, status, role] of requesters) {
      for (const change of await changes()) {
        for (const why of ['צריך הרשאה לעבודה', ' ', '']) {
          const user = await person(status, UNIT_1, role);
          const grant = await ownGrant(user, change.target_grant);
          const args = [change.change_kind, why, change.wanted_role, change.target_unit];
          const details = change.new_details ? JSON.stringify(change.new_details) : null;
          const sql = `select public.request_access_change($1, $2, $3, $4::uuid, $5::uuid,
            $6::jsonb) as v`;
          const before = await p.old(user, sql, [...args, grant, details]);
          const after = await p.route(user, '/changes/request', {
            ...change,
            why,
            target_grant: grant,
          });
          const label = `${who}, ${change.change_kind}, ${JSON.stringify(change)}, ${why}`;
          const answer = (after.answer as { request_id?: string }).request_id ?? after.answer;
          assert.deepEqual(
            { ...after, answer: normalised(answer) },
            { ...before, answer: normalised(before.answer) },
            label,
          );
        }
      }
    }
  });

  /** `own` stands for the requester's own grant, filled in per person. */
  function ownGrant(user: string, grant: string | null | undefined) {
    if (grant !== 'own') return Promise.resolve(grant ?? null);
    return h.pg
      .query<{ id: string }>('select id from public.role_grants where user_id = $1', [user])
      .then(({ rows }) => rows[0]?.id ?? MISSING);
  }

  function changes() {
    const none = { wanted_role: null, target_unit: null, target_grant: null, new_details: null };
    return Promise.resolve([
      { ...none, change_kind: 'add_role', wanted_role: 'editor', target_unit: UNIT_2 },
      { ...none, change_kind: 'add_role', wanted_role: 'admin' },
      { ...none, change_kind: 'add_role', wanted_role: 'editor', target_unit: OFF_UNIT },
      { ...none, change_kind: 'remove_role', target_grant: 'own' },
      { ...none, change_kind: 'remove_role', target_grant: MISSING },
      { ...none, change_kind: 'move_unit', target_unit: UNIT_2 },
      { ...none, change_kind: 'details', new_details: { first_name: 'חדש' } },
      { ...none, change_kind: 'details', new_details: { shoe_size: '44' } },
      { ...none, change_kind: 'details' },
      { ...none, change_kind: 'promote' },
    ]);
  }

  it('answers 400 for a bad body and 401 without a token', async () => {
    const token = await h.token(USERS.admin);
    const post = (path: string, body: unknown) =>
      h.request(`/access${path}`, token, { method: 'POST', body: JSON.stringify(body) });
    assert.equal((await post('/profiles/approve', { user: 'x', role: 'viewer' })).status, 400);
    assert.equal((await post('/changes/request', { change_kind: 'details' })).status, 400);
    const noToken = await h.request('/access/changes/request', 'bad', { method: 'POST' });
    assert.equal(noToken.status, 401);
  });
});
