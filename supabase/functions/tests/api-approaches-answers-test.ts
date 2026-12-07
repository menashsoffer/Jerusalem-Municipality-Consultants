import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1, USERS } from '../../tests/access-fixture.ts';
import { OTHER_SUPPLIER, SUPPLIER_ACCOUNT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// POST /approaches/answer: a staff member writes down an answer that came by email or phone.

const REQ = '50000000-0000-0000-0000-0000000000a3';
const STAFF = ['admin', 'manager', 'editor'];

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });

describe('approach answer route', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    await h.pg.exec(`insert into public.engagement_requests
      (id, unit_id, subject, estimated_value, value_includes_vat) values
      ('${REQ}', '${UNIT_1}', 'בקשה', 5000, false)`);
  });
  beforeEach(() =>
    h.pg.exec(`
      delete from public.approach_responses;
      delete from public.supplier_approaches;
      insert into public.supplier_approaches (request_id, supplier_id, approached_on,
        channel, respond_by) values
        ('${REQ}', '${SUPPLIER}', '${day(0)}', 'portal', '${day(7)}'),
        ('${REQ}', '${OTHER_SUPPLIER}', '${day(0)}', 'email', null);`),
  );
  after(async () => {
    await h.close();
  });

  async function approachOf(supplier: string) {
    const { rows } = await h.pg.query<{ id: string }>(
      'select id from public.supplier_approaches where request_id = $1 and supplier_id = $2',
      [REQ, supplier],
    );
    return rows[0]?.id ?? '';
  }
  async function answer(user: string, supplier: string, fields: Record<string, unknown>) {
    const offer = { answer: 'offer', offerAmount: '120000.50', offerIncludesVat: true };
    const base = {
      approachId: await approachOf(supplier),
      receivedOn: day(0),
      note: 'התקבל במייל',
      ...(fields.answer === 'declined' ? {} : offer),
      ...fields,
    };
    const response = await h.request('/approaches/answer', await h.token(user), {
      method: 'POST',
      body: JSON.stringify(base),
    });
    if (response.ok) return 'ok';
    const { message } = (await response.json()) as { message: string };
    return /^(invalid|reason):/u.test(message) ? message : String(response.status);
  }
  async function answers() {
    const { rows } = await h.pg.query<Record<string, unknown>>(
      `select a.supplier_id, x.answer, x.offer_amount::float, x.offer_includes_vat,
        x.decline_reason, x.note, x.source, x.received_on::text
      from public.approach_responses x join public.supplier_approaches a on a.id = x.approach_id
      order by a.supplier_id`,
    );
    return rows;
  }
  const declined = { answer: 'declined', declineReason: 'no_capacity' };

  it('records answers by role, refusing a bad amount, a bad date and a second answer', async () => {
    const staff = [
      'reason:approach_amount',
      'reason:approach_amount',
      'reason:date_invalid',
      'reason:date_invalid',
      'reason:date_invalid',
      'reason:reason_required',
      'ok',
      'reason:approach_answered',
    ];
    const others = staff.map(() => '403');
    const seen: Record<string, unknown> = {};
    const expected: Record<string, unknown> = {};
    for (const [role, user] of Object.entries(USERS)) {
      expected[role] = STAFF.includes(role) ? [staff, 1] : [others, 0];
      await h.pg.exec('delete from public.approach_responses');
      const steps = [
        await answer(user, SUPPLIER, { offerAmount: '0' }),
        await answer(user, SUPPLIER, { offerAmount: '12,000' }),
        await answer(user, SUPPLIER, { receivedOn: day(1) }),
        await answer(user, SUPPLIER, { receivedOn: day(-1) }),
        await answer(user, SUPPLIER, { receivedOn: '2026-02-30' }),
        await answer(user, SUPPLIER, { answer: 'declined', declineReason: 'other', note: ' ' }),
        await answer(user, SUPPLIER, {}),
        await answer(user, SUPPLIER, declined),
      ];
      seen[role] = [steps, (await answers()).length];
    }
    assert.deepEqual(seen, expected);
  });

  it('saves the offer as written, trimmed, from the staff source', async () => {
    assert.equal(await answer(USERS.editor, SUPPLIER, {}), 'ok');
    assert.deepEqual(await answers(), [
      {
        supplier_id: SUPPLIER,
        answer: 'offer',
        offer_amount: 120000.5,
        offer_includes_vat: true,
        decline_reason: null,
        note: 'התקבל במייל',
        source: 'staff',
        received_on: day(0),
      },
    ]);
  });

  it('records an answer that came by email, on or before the deadline', async () => {
    const email = { answer: 'declined', declineReason: 'no_capacity' };
    assert.equal(
      await answer(USERS.viewer, OTHER_SUPPLIER, { ...email, receivedOn: day(0) }),
      '403',
    );
    for (const receivedOn of [day(1), 'soon']) {
      const outcome = await answer(USERS.editor, OTHER_SUPPLIER, { ...email, receivedOn });
      assert.equal(outcome, 'reason:date_invalid', receivedOn);
    }
    assert.equal(await answers().then((rows) => rows.length), 0);
    assert.equal(
      await answer(USERS.editor, OTHER_SUPPLIER, { ...email, receivedOn: day(0) }),
      'ok',
    );
    const [saved] = await answers();
    assert.deepEqual([saved?.source, saved?.decline_reason], ['staff', 'no_capacity']);
  });

  it('opens the offer to staff once the deadline has passed', async () => {
    const listed = async (user: string) => {
      const response = await h.request('/approaches/list', await h.token(user), {
        method: 'POST',
        body: JSON.stringify({ request: REQ }),
      });
      const list = (await response.json()) as {
        supplierId: string;
        answer: Record<string, unknown>;
      }[];
      return list.find((item) => item.supplierId === SUPPLIER);
    };
    assert.equal(await answer(USERS.editor, SUPPLIER, {}), 'ok');
    const sealed = await listed(USERS.editor);
    assert.equal(sealed?.answer.offerAmount, undefined, 'sealed before the deadline');
    await h.pg.exec(`update public.supplier_approaches set approached_on = current_date - 9,
      respond_by = current_date - 1 where supplier_id = '${SUPPLIER}'`);
    for (const user of [USERS.editor, USERS.auditor]) {
      const open = await listed(user);
      assert.equal(open?.answer.offerAmount, 120000.5, `${user} reads the opened offer`);
      assert.equal(open.answer.offerIncludesVat, true);
    }
  });
});
