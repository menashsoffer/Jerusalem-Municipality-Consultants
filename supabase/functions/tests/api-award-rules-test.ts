// Stage C (25.11): a request ends with a winner whose offer is open, chosen by an editor of
// the unit. The supplier learns it was chosen; others that offered learn they were not.
// Moved from supabase/tests/request-award-test.ts, which called the old award SQL function (#455).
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
import { israelDay as day } from './golden-support.ts';
import { harness, type Harness } from './api-support.ts';

const WIN = '70000000-0000-0000-0000-000000000001';
const LOSE = '70000000-0000-0000-0000-000000000002';

describe('awarding a request through the route', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
  });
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
  after(async () => {
    await h.close();
  });

  /** 'ok', or the refusal message or SQL code the route answered with. */
  async function award(user: string, approach: string, note: string | null = null) {
    const init = { method: 'POST', body: JSON.stringify({ request: REQUEST, approach, note }) };
    const response = await h.request('/approaches/award', await h.token(user), init);
    if (response.ok) return 'ok';
    const { code, message } = (await response.json()) as { code: string; message: string };
    return /^(invalid|reason):/u.test(message) ? message : code;
  }
  async function toAward(user = USERS.editor) {
    const response = await h.request('/overview/home', await h.token(user));
    return ((await response.json()) as { requests_to_award: number }).requests_to_award;
  }

  it('awards an open offer, closes the request and records who did it', async () => {
    assert.equal(await toAward(), 1);
    assert.equal(await award(USERS.editor, WIN, '  הזולה ביותר  '), 'ok');
    const { rows } = await h.pg.query(
      `select status, supplier_id, awarded_approach_id, awarded_by, award_note
       from public.engagement_requests where id = $1`,
      [REQUEST],
    );
    assert.deepEqual(rows[0], {
      status: 'awarded',
      supplier_id: SUPPLIER,
      awarded_approach_id: WIN,
      awarded_by: USERS.editor,
      award_note: 'הזולה ביותר',
    });
    assert.equal(await award(USERS.editor, LOSE), 'invalid:request_closed');
    assert.equal(await toAward(), 0);
  });

  it('refuses viewers, other approaches, sealed offers and declines', async () => {
    assert.equal(await award(USERS.viewer, WIN), '42501');
    await h.pg.exec(`update public.supplier_approaches set respond_by = '${day(3)}'
      where id = '${WIN}'`);
    assert.equal(await award(USERS.editor, WIN), 'reason:approach_award_offer', 'still sealed');
    const elsewhere = '70000000-0000-0000-0000-000000000009';
    assert.equal(await award(USERS.editor, elsewhere), 'reason:approach_award_offer');
    assert.equal(
      await toAward(),
      0,
      'a request with an approach still before its deadline does not wait for a winner',
    );
    await h.pg.exec(`update public.approach_responses set answer = 'declined',
      offer_amount = null, offer_includes_vat = null, decline_reason = 'no_capacity'
      where approach_id = '${LOSE}'`);
    assert.equal(await award(USERS.editor, LOSE), 'reason:approach_award_offer');
    assert.match(
      await award(USERS.editor, LOSE, 'x'.repeat(2001)),
      /approach_award_note|approach_award_offer/u,
    );
  });

  it('tells the winner it was chosen and the other bidder it was not', async () => {
    const result = async (person: string, supplier: string) => {
      const { rows } = await as(h.pg, person, () =>
        h.pg.query<{ v: { result: string | null }[] }>('select public.portal_approaches($1) as v', [
          supplier,
        ]),
      );
      return rows[0]?.v[0]?.result ?? null;
    };
    assert.equal(await result(PEOPLE.owner, SUPPLIER), null);
    assert.equal(await award(USERS.editor, WIN), 'ok');
    assert.equal(await result(PEOPLE.owner, SUPPLIER), 'selected');
    assert.equal(await result(PEOPLE.otherOwner, OTHER_SUPPLIER), 'not_selected');
  });
});
