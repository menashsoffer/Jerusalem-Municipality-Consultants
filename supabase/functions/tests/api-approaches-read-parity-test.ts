import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1, USERS } from '../../tests/access-fixture.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  SUPPLIER_ACCOUNT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// POST /approaches/list and /approaches/last for every role and for supplier accounts, with
// the expected outcome and answer written out (sealed offers shown without their amount).

const REQ = '50000000-0000-0000-0000-0000000000b1';
const CALLERS = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });

describe('approach reading routes by caller', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    await h.pg.exec(`insert into public.engagement_requests
      (id, unit_id, subject, estimated_value, value_includes_vat) values
      ('${REQ}', '${UNIT_1}', 'בקשה', 5000, false)`);
  });
  beforeEach(() => reset('offer'));
  after(async () => {
    await h.close();
  });

  /** SUPPLIER answered before its deadline (sealed), OTHER_SUPPLIER after it closed. */
  async function reset(sealedAnswer: 'offer' | 'declined') {
    const sealed =
      sealedAnswer === 'offer'
        ? `'offer', 40000, true, null, 'הערה'`
        : `'declined', null, null, 'other', 'אין זמן'`;
    await h.pg.exec(`
      delete from public.approach_responses;
      delete from public.supplier_approaches;
      insert into public.supplier_approaches (request_id, supplier_id, approached_on, channel,
        respond_by) values
        ('${REQ}', '${SUPPLIER}', '${day(-3)}', 'portal', '${day(3)}'),
        ('${REQ}', '${OTHER_SUPPLIER}', '${day(-10)}', 'portal', '${day(-1)}');
      insert into public.approach_responses (approach_id, answer, offer_amount,
        offer_includes_vat, decline_reason, note, source, received_on)
      select a.id, ${sealed}, 'staff', '${day(-1)}'::date from public.supplier_approaches a
      where a.supplier_id = '${SUPPLIER}'
      union all
      select a.id, 'offer', 45000.5, false, null, 'הערה', 'staff', '${day(-2)}'::date
      from public.supplier_approaches a where a.supplier_id = '${OTHER_SUPPLIER}';`);
  }

  async function post(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/approaches/${path}`, await h.token(user), init);
    const json: unknown = await response.json();
    return { status: response.status, json };
  }
  const MEMBERS = ['admin', 'manager', 'editor', 'viewer', 'otherViewer', 'auditor'];
  const LISTERS = ['admin', 'manager', 'editor', 'auditor'];
  interface Item {
    supplierId: string;
    sealed: boolean;
    respondBy: string;
    answer: Record<string, unknown>;
  }
  type Listed = [sealed: Item, open: Item];
  const SEALED_KEYS = ['answer', 'createdAt', 'declineReason', 'id', 'receivedOn', 'source'];

  function assertListed(role: string, [sealed, open]: Listed) {
    assert.deepEqual(
      [sealed.supplierId, sealed.sealed, sealed.respondBy],
      [SUPPLIER, true, day(3)],
    );
    assert.deepEqual(Object.keys(sealed.answer).sort(), SEALED_KEYS, role);
    assert.doesNotMatch(JSON.stringify(sealed), /:40000[,}]/u, `${role} the sealed amount`);
    assert.deepEqual([open.supplierId, open.sealed], [OTHER_SUPPLIER, false]);
    assert.equal(open.answer.offerAmount, 45000.5, `${role} the opened offer`);
    assert.equal(open.answer.offerIncludesVat, false);
  }

  it('lists approaches and answers for staff only, a sealed offer without its amount', async () => {
    for (const [role, user] of Object.entries(CALLERS)) {
      const { status, json } = await post(user, 'list', { request: REQ });
      if (LISTERS.includes(role)) {
        assert.equal(status, 200, role);
        assertListed(role, json as Listed);
      } else {
        assert.deepEqual([status, json], [403, { code: '42501', message: 'Not authorized' }], role);
      }
    }
  });

  it('lists a sealed decline as sealed, with its reason', async () => {
    await reset('declined');
    const { json } = await post(USERS.editor, 'list', { request: REQ });
    const [sealed, open] = json as Listed;
    assert.equal(sealed.sealed, true);
    assert.equal(sealed.answer.answer, 'declined');
    assert.equal(sealed.answer.declineReason, 'other');
    assert.equal(open.answer.answer, 'offer');
  });

  it('gives the last approach date to members of staff', async () => {
    const both = [SUPPLIER, OTHER_SUPPLIER];
    const dates = [
      { supplierId: SUPPLIER, lastOn: day(-3) },
      { supplierId: OTHER_SUPPLIER, lastOn: day(-10) },
    ];
    for (const [role, user] of Object.entries(CALLERS)) {
      const member = MEMBERS.includes(role);
      const two = await post(user, 'last', { suppliers: both });
      assert.equal(two.status, member ? 200 : 403, `${role} two suppliers`);
      if (member) assert.deepEqual(two.json, dates, role);
      const none = await post(user, 'last', { suppliers: [] });
      assert.deepEqual([none.status, member ? none.json : []], member ? [200, []] : [403, []]);
      const many = await post(user, 'last', {
        suppliers: Array.from({ length: 51 }, () => SUPPLIER),
      });
      assert.equal(many.status, member ? 400 : 403, `${role} 51 suppliers`);
    }
  });
});
