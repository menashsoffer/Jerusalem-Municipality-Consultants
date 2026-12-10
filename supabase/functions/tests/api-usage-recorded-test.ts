import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { parity, recorded, type Outcome } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { israelDay, replayDay } from './golden-support.ts';

replayDay('api-usage');

// usage/summary, usage/events and usage/telemetry for every role, against what usage_summary,
// record_usage_events and record_web_telemetry answered on identical rows (recorded()). The
// old functions raised PostgREST's PT401, PT403 and PT429; the private ones raise 42501 and
// 54000, which the api answers with 403 and 429.

const POSTGREST: Record<string, string> = { PT401: '42501', PT403: '42501', PT429: '54000' };
const VISIT = '70000000-0000-0000-0000-000000000001';

const TABLES = [
  `select role, kind, screen, action, step, duration_ms, device from public.usage_events`,
  `select name, value, bounded, error_code, kind, screen, cause, request, role, device,
    site_version from public.web_telemetry`,
];

function same(outcome: Outcome): Outcome {
  const answer = outcome.answer;
  if (typeof answer === 'string') return { ...outcome, answer: POSTGREST[answer] ?? answer };
  return outcome;
}

const START = { visit_id: VISIT, kind: 'visit_start', screen: 'catalog', device: 'desktop' };
const BATCHES: unknown[][] = [
  [START],
  [
    { ...START, kind: 'screen_view', duration_ms: 1200 },
    { ...START, kind: 'action', action: 'search' },
    { ...START, kind: 'step', screen: 'engagement', step: 2 },
    { ...START, kind: 'visit_end', duration_ms: 5000 },
  ],
  [{ ...START, kind: 'teleport' }],
  [{ ...START, user_id: USERS.admin }],
  [],
  Array.from({ length: 51 }, () => START),
];

const ERROR = {
  name: 'error',
  error_code: 'server',
  kind: 'server',
  screen: 'catalog',
  cause: 'network',
  request: 'catalog/snapshot',
  device: 'phone',
  site_version: 'abc123',
};
const TELEMETRY: unknown[][] = [
  [ERROR, { name: 'LCP', value: 100, bounded: true }],
  [{ name: 'LCP', value: 'fast' }],
  [{ ...ERROR, secret: 'x' }],
  [{ value: 1 }],
  [],
  Array.from({ length: 51 }, () => ({ name: 'LCP', value: 1 })),
];

describe('usage routes answer as usage_summary, record_usage_events and record_web_telemetry did', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    p = recorded('api-usage', parity(h, TABLES, '/usage'));
  });
  after(async () => {
    await h.close();
  });

  it('records usage events the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const [i, events] of BATCHES.entries()) {
        const sql = 'select public.record_usage_events($1::jsonb)';
        const before = same(await p.old(user, sql, [JSON.stringify(events)]));
        const after = await p.route(user, '/events', { events });
        assert.deepEqual(after, before, `${role}, batch ${String(i)}`);
      }
    }
  });

  it('records telemetry the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const [i, events] of TELEMETRY.entries()) {
        const sql = 'select public.record_web_telemetry($1::jsonb)';
        const before = same(await p.old(user, sql, [JSON.stringify(events)]));
        const after = await p.route(user, '/telemetry', { events });
        assert.deepEqual(after, before, `${role}, batch ${String(i)}`);
      }
    }
  });

  it('sums up usage the same way for every role and range', async () => {
    const ranges: [string, string, string | null][] = [
      [israelDay(-1), israelDay(1), null],
      [israelDay(-1), israelDay(1), 'viewer'],
      [israelDay(1), israelDay(-1), null],
      [israelDay(-500), israelDay(0), null],
    ];
    for (const [role, user] of Object.entries(USERS)) {
      for (const [from_day, to_day, only_role] of ranges) {
        const sql = 'select public.usage_summary($1::date, $2::date, $3) as v';
        const before = same(await p.old(user, sql, [from_day, to_day, only_role]));
        const after = await p.route(user, '/summary', { from_day, to_day, only_role });
        assert.deepEqual(after, before, `${role}, ${from_day}, ${to_day}, ${String(only_role)}`);
      }
    }
  });

  it('answers 400 for a bad body', async () => {
    const token = await h.token(USERS.admin);
    const post = (path: string, body: unknown) =>
      h.request(`/usage${path}`, token, { method: 'POST', body: JSON.stringify(body) });
    assert.equal((await post('/summary', { from_day: '1.1.2026', to_day: null })).status, 400);
    assert.equal((await post('/events', { events: 'many' })).status, 400);
    assert.equal((await post('/telemetry', [])).status, 400);
  });
});
