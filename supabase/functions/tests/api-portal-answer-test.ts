import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1 } from '../../tests/access-fixture.ts';
import { PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// POST /api/portal/approaches/answer and /withdraw: input checks and status mapping.

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const GOOD = { approach_id: MISSING, answer: 'declined', decline_reason: 'too_short' };

describe('portal answer routes', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  const post = async (path: string, body: unknown, user: string = PEOPLE.owner) =>
    h.request(`/portal/approaches${path}`, await h.token(user), {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('refuses extra fields, a non-UUID id and an unknown answer', async () => {
    assert.equal((await post('/answer', { ...GOOD, extra: 1 })).status, 400);
    assert.equal((await post('/answer', { ...GOOD, approach_id: 'x' })).status, 400);
    assert.equal((await post('/answer', { ...GOOD, answer: 'maybe' })).status, 400);
    assert.equal((await post('/answer', { ...GOOD, offer_amount: [] })).status, 400);
    assert.equal((await post('/withdraw', { response_id: 'x' })).status, 400);
    assert.equal((await post('/withdraw', { response_id: MISSING, extra: 1 })).status, 400);
  });

  it('refuses a missing token', async () => {
    for (const path of ['/answer', '/withdraw']) {
      const bare = await h.request(`/portal/approaches${path}`, undefined, {
        method: 'POST',
        body: JSON.stringify(GOOD),
      });
      assert.equal(bare.status, 401, path);
    }
  });

  it('answers an unknown approach or answer as supplier_unavailable', async () => {
    for (const [path, body] of [
      ['/answer', GOOD],
      ['/withdraw', { response_id: MISSING }],
    ] as const) {
      const response = await post(path, body);
      assert.equal(response.status, 404, path);
      assert.equal(
        ((await response.json()) as { message: string }).message,
        'reason:supplier_unavailable',
      );
    }
  });

  it('maps a refused write to its status and reason', async () => {
    const open = await approach(5);
    const closed = await approach(-1);
    const decline = (id: string) => ({ ...GOOD, approach_id: id });
    const refused = await post('/answer', decline(closed));
    assert.equal(refused.status, 400);
    assert.equal(((await refused.json()) as { message: string }).message, 'reason:approach_closed');
    const bad = await post('/answer', { ...decline(open), answer: 'offer', offer_amount: -1 });
    assert.equal(bad.status, 400);
    assert.equal(((await bad.json()) as { message: string }).message, 'reason:approach_amount');
    const made = await post('/answer', decline(open));
    assert.equal(made.status, 200);
    const saved = (await made.json()) as { id: string; answer: string };
    assert.equal(saved.answer, 'declined');
    assert.equal((await post('/answer', decline(open))).status, 409);
    assert.equal((await post('/withdraw', { response_id: saved.id })).status, 204);
    assert.equal((await post('/withdraw', { response_id: saved.id })).status, 404);
    assert.equal((await post('/answer', decline(open))).status, 200);
  });

  async function approach(offset: number) {
    const { rows } = await h.pg.query<{ id: string }>(
      `with r as (insert into public.engagement_requests (unit_id, subject, subject_key,
         estimated_value, value_includes_vat) values ($1, 'ייעוץ', 'consulting', 1000, true)
         returning id)
       insert into public.supplier_approaches (request_id, supplier_id, approached_on, channel,
         respond_by) select r.id, $2, current_date - 30, 'portal', current_date + $3::int
         from r returning id`,
      [UNIT_1, SUPPLIER, offset],
    );
    return rows[0]?.id ?? '';
  }
});
