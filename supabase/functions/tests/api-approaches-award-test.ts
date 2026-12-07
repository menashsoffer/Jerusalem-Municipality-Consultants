import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import { as } from '../../tests/pglite.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  REQUEST,
  SUPPLIER_ACCOUNT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// POST /approaches/award: who may award, which offers can win, what the request keeps, and
// what the winner and the losing bidder are told.

const WIN = '70000000-0000-0000-0000-000000000001';
const LOSE = '70000000-0000-0000-0000-000000000002';
const OTHER_REQUEST_APPROACH = '70000000-0000-0000-0000-000000000009';
const OTHER_REQUEST = '70000000-0000-0000-0000-0000000000f1';
const CALLERS = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });

describe('api /approaches/award', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await h.close();
  });
  /** WIN offered 40000 and LOSE 45000, both answered after their deadline passed. */
  beforeEach(async () => {
    await h.pg.exec(`
      delete from public.approach_responses;
      update public.engagement_requests set status = 'submitted', awarded_approach_id = null,
        awarded_at = null, awarded_by = null, award_note = null, supplier_id = null;
      delete from public.supplier_approaches;
      insert into public.supplier_approaches (id, request_id, supplier_id, approached_on,
        channel, respond_by) values
        ('${WIN}', '${REQUEST}', '${SUPPLIER}', '${day(-10)}', 'portal', '${day(-1)}'),
        ('${LOSE}', '${REQUEST}', '${OTHER_SUPPLIER}', '${day(-10)}', 'portal', '${day(-1)}');
      insert into public.approach_responses (approach_id, answer, offer_amount,
        offer_includes_vat, source, received_on) values
        ('${WIN}', 'offer', 40000, true, 'staff', '${day(-2)}'),
        ('${LOSE}', 'offer', 45000, true, 'staff', '${day(-2)}');`);
  });

  async function award(user: string, approach: string, note: string | null = null) {
    const body = JSON.stringify({ request: REQUEST, approach, note });
    const response = await h.request('/approaches/award', await h.token(user), {
      method: 'POST',
      body,
    });
    if (response.status === 204) return 'ok';
    const { message } = (await response.json()) as { message: string };
    return /^(invalid|reason):/u.test(message) ? message : String(response.status);
  }
  async function saved() {
    const { rows } = await h.pg.query<Record<string, unknown>>(
      `select status, supplier_id, awarded_approach_id, awarded_by, award_note
       from public.engagement_requests where id = $1`,
      [REQUEST],
    );
    return rows[0];
  }
  const waiting = (user: string) =>
    as(h.pg, user, async () => {
      const { rows } = await h.pg.query<{ v: { requests_to_award: number } }>(
        'select public.home_overview() as v',
      );
      return rows[0]?.v.requests_to_award;
    });
  const result = (person: string, supplier: string) =>
    as(h.pg, person, async () => {
      const { rows } = await h.pg.query<{ v: { result: string | null }[] }>(
        'select public.portal_approaches($1) as v',
        [supplier],
      );
      return rows[0]?.v[0]?.result ?? null;
    });

  it('awards an open offer, closes the request and records who did it', async () => {
    assert.equal(await waiting(USERS.editor), 1);
    assert.equal(await award(USERS.editor, WIN, '  הזולה ביותר  '), 'ok');
    assert.deepEqual(await saved(), {
      status: 'awarded',
      supplier_id: SUPPLIER,
      awarded_approach_id: WIN,
      awarded_by: USERS.editor,
      award_note: 'הזולה ביותר',
    });
    assert.equal(await award(USERS.editor, LOSE), 'invalid:request_closed');
    assert.equal(await waiting(USERS.editor), 0);
  });

  it('refuses a viewer, another request, a sealed offer and a declined answer', async () => {
    assert.equal(await award(USERS.viewer, WIN), '403');
    await h.pg.exec(`update public.supplier_approaches set respond_by = '${day(3)}'
      where id = '${WIN}'`);
    assert.equal(await award(USERS.editor, WIN), 'reason:approach_award_offer');
    assert.equal(await waiting(USERS.editor), 0, 'an approach before its deadline does not wait');
    await h.pg.exec(`insert into public.engagement_requests (id, unit_id, subject,
        estimated_value, value_includes_vat) select '${OTHER_REQUEST}',
        unit_id, 'בקשה אחרת', 5000, false
        from public.engagement_requests where id = '${REQUEST}';
      insert into public.supplier_approaches (id, request_id, supplier_id, approached_on,
        channel, respond_by) values ('${OTHER_REQUEST_APPROACH}', '${OTHER_REQUEST}',
        '${SUPPLIER}', '${day(-10)}', 'portal', '${day(-1)}');
      insert into public.approach_responses (approach_id, answer, offer_amount,
        offer_includes_vat, source, received_on)
        values ('${OTHER_REQUEST_APPROACH}', 'offer', 1000, true, 'staff', '${day(-2)}');`);
    assert.equal(await award(USERS.editor, OTHER_REQUEST_APPROACH), 'reason:approach_award_offer');
    assert.equal((await saved())?.awarded_approach_id, null);
    await h.pg.exec(`update public.approach_responses set answer = 'declined',
      offer_amount = null, offer_includes_vat = null, decline_reason = 'no_capacity'
      where approach_id = '${LOSE}'`);
    assert.equal(await award(USERS.editor, LOSE), 'reason:approach_award_offer');
    assert.equal((await saved())?.status, 'submitted');
  });

  it('refuses a note over 2000 characters and keeps one of 2000', async () => {
    const long = await award(USERS.editor, LOSE, 'x'.repeat(2001));
    assert.equal(long, 'reason:approach_award_note');
    assert.equal((await saved())?.status, 'submitted');
    assert.equal(await award(USERS.editor, LOSE, 'x'.repeat(2000)), 'ok');
    assert.equal((await saved())?.award_note, 'x'.repeat(2000));
  });

  it('tells the winner it was chosen and the other bidder it was not', async () => {
    assert.equal(await result(PEOPLE.owner, SUPPLIER), null);
    assert.equal(await award(USERS.editor, WIN), 'ok');
    assert.equal(await result(PEOPLE.owner, SUPPLIER), 'selected');
    assert.equal(await result(PEOPLE.otherOwner, OTHER_SUPPLIER), 'not_selected');
  });

  it('answers every caller the same steps with the same outcome and row', async () => {
    const steps: [string, string | null][] = [
      [WIN, null],
      [LOSE, 'x'.repeat(2001)],
      [LOSE, ' הצעה זולה '],
      [LOSE, null],
    ];
    const seen: Record<string, unknown> = {};
    for (const [role, user] of Object.entries(CALLERS)) {
      await h.pg.exec(`update public.supplier_approaches set respond_by = '${day(3)}'
        where id = '${WIN}';
        update public.engagement_requests set status = 'submitted', awarded_approach_id = null,
          awarded_at = null, awarded_by = null, award_note = null, supplier_id = null;`);
      const outcomes: string[] = [];
      for (const [approach, note] of steps) outcomes.push(await award(user, approach, note));
      seen[role] = [outcomes, (await saved())?.status, (await saved())?.award_note];
    }
    const staff = [
      ['reason:approach_award_offer', 'reason:approach_award_note', 'ok', 'invalid:request_closed'],
      'awarded',
      'הצעה זולה',
    ];
    const refused = [['403', '403', '403', '403'], 'submitted', null];
    const expected: Record<string, unknown> = {};
    for (const role of Object.keys(CALLERS)) {
      expected[role] = ['admin', 'manager', 'editor'].includes(role) ? staff : refused;
    }
    assert.deepEqual(seen, expected);
  });
});
