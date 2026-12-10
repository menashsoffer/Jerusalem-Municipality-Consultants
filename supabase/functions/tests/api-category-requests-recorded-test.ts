import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { harness, routeOutcome, sqlOutcome, type Harness } from './api-support.ts';
import { recording, stable, replayDay } from './golden-support.ts';

replayDay('api-category-requests');

// The category request route for every role, against what the dropped decide_category_request
// did to an identical row: same outcome, same row (golden-support.ts, recording()). Also the
// route-level answers for all three decision routes: 401 and a strict body.

const g = recording('api-category-requests');

const ACTIVE = '40000000-0000-0000-0000-0000000000e1';
const INACTIVE = '40000000-0000-0000-0000-0000000000e2';
const MISSING = '40000000-0000-0000-0000-0000000000ff';
const BASE = '/admin-queues';
const ROUTES = ['identifier-candidates', 'threshold-proposals', 'category-requests'];

describe('category request decisions answer as the SQL function did', () => {
  let h: Harness;
  let serial = 0;
  before(async () => {
    h = await harness();
    await h.pg.exec(`insert into public.categories (id, name, description, active) values
      ('${ACTIVE}', 'קטגוריה פעילה', 'תיאור', true),
      ('${INACTIVE}', 'קטגוריה לא פעילה', 'תיאור', false)`);
  });
  after(async () => {
    await h.close();
  });

  async function request() {
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.category_requests (proposed_name, description)
      values ($1, 'בקשת קטגוריה לדוגמה') returning id`,
      [`תחום חדש ${String(++serial)}`],
    );
    return rows[0]?.id ?? '';
  }
  async function row(id: string) {
    const { rows } = await h.pg.query<Record<string, unknown>>(
      `select r.status, r.decided_by, r.decided_at is not null as decided, r.decision_note,
        r.resolved_category_id is not null as has_category,
        c.name = r.proposed_name as is_new, r.resolved_category_id = $2 as is_chosen
      from public.category_requests r
      left join public.categories c on c.id = r.resolved_category_id where r.id = $1`,
      [id, ACTIVE],
    );
    return rows[0];
  }
  interface Choice {
    readonly decision: string;
    readonly note: string | null;
    readonly category?: string;
  }
  const old = (user: string, id: string, { decision, note, category }: Choice) =>
    sqlOutcome(h, user, {
      sql: 'select public.decide_category_request($1, $2, $3, $4)',
      args: [id, decision, note, category ?? null],
    });
  const route = (user: string, id: string, choice: Choice) =>
    routeOutcome(h, user, {
      path: `${BASE}/category-requests/decide`,
      body: { request: id, ...choice },
    });

  const CASES: [string, Choice][] = [
    ['approved', { decision: 'approved', note: 'נדרש' }],
    ['approved without a note', { decision: 'approved', note: null }],
    ['rejected', { decision: 'rejected', note: 'סיבה טובה' }],
    ['rejected without a note', { decision: 'rejected', note: null }],
    ['rejected with a short note', { decision: 'rejected', note: 'x' }],
    ['linked', { decision: 'linked', note: 'קיים כבר', category: ACTIVE }],
    ['linked to an inactive category', { decision: 'linked', note: 'קיים', category: INACTIVE }],
    ['linked to a missing category', { decision: 'linked', note: 'קיים', category: MISSING }],
    ['linked without a category', { decision: 'linked', note: 'קיים כבר' }],
  ];

  it('decides the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const [name, choice] of CASES) {
        const [a, b] = [await request(), await request()];
        const label = `${role}: ${name}`;
        const before = await g.was(label, async () => [await old(user, a, choice), await row(a)]);
        assert.deepEqual(stable([await route(user, b, choice), await row(b)]), before, label);
      }
    }
  });

  it('answers 404 for a missing or already decided request, like the function', async () => {
    const decided = await request();
    const reject = { decision: 'rejected', note: 'סיבה טובה' };
    assert.equal(await route(USERS.admin, decided, reject), 'ok');
    const approve = { decision: 'approved', note: null };
    for (const [name, id] of Object.entries({ missing: MISSING, decided })) {
      const before = await g.was(name, () => old(USERS.admin, id, approve));
      assert.equal(await route(USERS.admin, id, approve), before);
      assert.equal(before, 'reason:already_decided');
    }
  });

  it('answers 200 with the new category id, or null for a rejection', async () => {
    const call = async (id: string, decision: string, note: string) => {
      const init = { method: 'POST', body: JSON.stringify({ request: id, decision, note }) };
      const response = await h.request(`${BASE}/category-requests/decide`, token, init);
      assert.equal(response.status, 200);
      return ((await response.json()) as { id: string | null }).id;
    };
    const token = await h.token(USERS.admin);
    assert.match((await call(await request(), 'approved', 'נדרש')) ?? '', /^[0-9a-f-]{36}$/u);
    assert.equal(await call(await request(), 'rejected', 'סיבה טובה'), null);
  });

  it('answers 401 without a token and 400 for a body that is not exact', async () => {
    const id = await request();
    const bodies = [
      { candidate: id, accept: true },
      { proposal: id, approve: true },
      { request: id, decision: 'approved' },
    ];
    for (const [i, name] of ROUTES.entries()) {
      const init = { method: 'POST', body: JSON.stringify(bodies[i]) };
      assert.equal((await h.request(`${BASE}/${name}/decide`, undefined, init)).status, 401);
      const path = `${BASE}/${name}/decide`;
      const extra = { path, body: { ...bodies[i], extra: 1 } };
      assert.equal(await routeOutcome(h, USERS.admin, extra), 'invalid:input');
      const notId = { path, body: { ...bodies[i], request: 'x', candidate: 'x', proposal: 'x' } };
      assert.equal(await routeOutcome(h, USERS.admin, notId), 'invalid:input');
    }
    assert.equal(
      await route(USERS.admin, id, { decision: 'deleted', note: null }),
      'invalid:input',
    );
    assert.equal((await row(id))?.status, 'pending');
  });
});
