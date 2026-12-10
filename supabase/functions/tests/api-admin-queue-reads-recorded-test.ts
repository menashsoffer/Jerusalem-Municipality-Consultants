import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { READS_FIXTURE } from './api-admin-queue-reads-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-admin-queue-reads');

// The admin queue GET routes for every role, against what the dropped addresses_to_check,
// load_control and error_cases answered from the same data (api-parity-support.ts, recorded()).

const ROUND_TRIP = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
const ERRORS = (days: string) =>
  `select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) as v from public.error_cases(${days}) e`;

describe('admin queue reads answer as the SQL functions did', () => {
  let h: Harness;
  let compare: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    await h.pg.exec(READS_FIXTURE);
    compare = recorded('api-admin-queue-reads', parity(h, [], '/admin-queues'));
  });
  after(async () => {
    await h.close();
  });

  async function same(sql: string, path: string) {
    for (const [role, user] of Object.entries(USERS)) {
      const before = await compare.old(user, sql, []);
      const after = await compare.route(user, path);
      assert.deepEqual(ROUND_TRIP(after.answer), ROUND_TRIP(before.answer), `${role}: ${path}`);
    }
  }

  it('lists addresses to check for an admin and refuses the others', async () => {
    await same('select public.addresses_to_check() as v', '/addresses');
    const answer = (await compare.route(USERS.admin, '/addresses')).answer as { items: unknown[] };
    assert.equal(answer.items.length, 1);
    assert.equal((await compare.route(USERS.editor, '/addresses')).answer, '42501');
  });

  it('reads load control for an admin or an auditor and refuses the others', async () => {
    await same('select public.load_control() as v', '/load-control');
    for (const user of [USERS.admin, USERS.auditor]) {
      const { answer } = await compare.route(user, '/load-control');
      assert.equal((answer as { jobs: unknown[] }).jobs.length, 2);
    }
    assert.equal((await compare.route(USERS.viewer, '/load-control')).answer, '42501');
  });

  it('reads error cases for each range the same way', async () => {
    const cases: [string, string | null][] = [
      ['', '7'],
      ['?days=1', '1'],
      ['?days=3650', '3650'],
      ['?days=all', 'null'],
      ['?days=0', '0'],
      ['?days=3651', '3651'],
    ];
    for (const [query, days] of cases) {
      await same(ERRORS(days ?? 'null'), `/error-cases${query}`);
    }
    const week = (await compare.route(USERS.admin, '/error-cases')).answer as unknown[];
    assert.equal(week.length, 2);
    const all = (await compare.route(USERS.admin, '/error-cases?days=all')).answer as unknown[];
    assert.equal(all.length, 4);
  });

  it('refuses a non-admin before the range, and a bad range with 400', async () => {
    assert.equal((await compare.route(USERS.auditor, '/error-cases?days=0')).answer, '42501');
    assert.equal((await compare.route(USERS.admin, '/error-cases?days=0')).answer, '22023');
    const bad = await h.request('/admin-queues/error-cases?days=abc', await h.token(USERS.admin));
    assert.equal(bad.status, 400);
  });

  it('answers 401 without a valid token', async () => {
    for (const path of ['/addresses', '/load-control', '/error-cases']) {
      assert.equal((await h.request(`/admin-queues${path}`, 'bad')).status, 401);
    }
  });
});
