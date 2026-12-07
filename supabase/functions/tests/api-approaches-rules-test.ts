import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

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

// The staff side of approaches that supabase/tests checked through the old SQL functions
// that recorded, listed, answered, extended and dated approaches (approach-responses-test.ts,
// engagement-shortlist-test.ts), now checked through the routes that replaced them (#455).

type Row = Record<string, unknown>;
const STATUS_CODE: Record<number, string> = { 400: '22023', 403: '42501', 404: 'P0002' };

describe('approach rules through the routes', () => {
  let h: Harness;
  let approach = '';
  const offerFile = () => `${SUPPLIER}/offers/${approach}/offer.pdf`;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  /** 'ok', 'ok <count>', the body for a list, or the refusal key or SQL code. */
  async function call(user: string, path: string, body: unknown): Promise<unknown> {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/approaches/${path}`, await h.token(user), init);
    const json = (await response.json()) as { message?: string; count?: number } | Row[];
    if (response.ok) {
      if (Array.isArray(json)) return json;
      return json.count === undefined ? json : `ok ${String(json.count)}`;
    }
    const message = (json as { message?: string }).message ?? '';
    if (/^(invalid|reason):/u.test(message)) return message;
    return STATUS_CODE[response.status] ?? message;
  }
  const record = (user: string, due: string | null = day(7), more: Row = {}) =>
    call(user, 'record', {
      request: REQUEST,
      suppliers: [SUPPLIER],
      channel: 'portal',
      respondBy: due,
      ...more,
    });
  const staffView = async (user: string) =>
    (await call(user, 'list', { request: REQUEST })) as Row[];
  const approachOf = async (supplier: string) => {
    const { rows } = await h.pg.query<{ id: string }>(
      'select id from public.supplier_approaches where supplier_id = $1',
      [supplier],
    );
    return rows[0]?.id ?? '';
  };

  it('records approaches with a deadline, only for an editor of the unit', async () => {
    assert.equal(await record(USERS.viewer), '42501');
    for (const due of [day(0), day(91), '2026-02-30', null]) {
      assert.equal(await record(USERS.editor, due), 'reason:approach_deadline', String(due));
    }
    assert.equal(await record(USERS.editor), 'ok 1');
    assert.equal(await record(USERS.editor), 'ok 0', 'a supplier keeps its first approach');
    const email = { suppliers: [OTHER_SUPPLIER], channel: 'email' };
    assert.equal(await record(USERS.editor, null, email), 'ok 1');
    approach = await approachOf(SUPPLIER);
    await as(h.pg, PEOPLE.owner, async () => {
      await h.pg.query(
        "insert into storage.objects (bucket_id, name) values ('supplier-documents', $1)",
        [offerFile()],
      );
      const offer = {
        approach_id: approach,
        answer: 'offer',
        offer_amount: '120000.50',
        offer_includes_vat: true,
        file_path: offerFile(),
      };
      await h.pg.query('select public.portal_answer_approach($1::jsonb)', [JSON.stringify(offer)]);
    });
  });

  it('keeps the offer sealed from staff until the deadline', async () => {
    const view = await staffView(USERS.editor);
    const sealed = view.find((r) => r.supplierId === SUPPLIER) ?? {};
    assert.equal(sealed.sealed, true);
    assert.deepEqual(Object.keys(sealed.answer as Row).sort(), [
      'answer',
      'createdAt',
      'declineReason',
      'id',
      'receivedOn',
      'source',
    ]);
    assert.equal(await call(USERS.viewer, 'list', { request: REQUEST }), '42501');
  });

  it('records an answer that came by email, on or before the deadline', async () => {
    const other = await approachOf(OTHER_SUPPLIER);
    const staff = (user: string, receivedOn: string) =>
      call(user, 'answer', {
        approachId: other,
        answer: 'declined',
        declineReason: 'no_capacity',
        note: null,
        receivedOn,
      });
    assert.equal(await staff(USERS.viewer, day(0)), '42501');
    assert.equal(await staff(USERS.editor, day(1)), 'reason:date_invalid');
    assert.equal(await staff(USERS.editor, 'soon'), 'reason:date_invalid');
    const saved = (await staff(USERS.editor, day(0))) as Row;
    assert.equal(saved.source, 'staff');
  });

  it('moves the deadline only forward, with a reason', async () => {
    const extend = (user: string, due: string, reason = 'ביקשו עוד זמן') =>
      call(user, 'extend', { request: REQUEST, respondBy: due, reason });
    assert.equal(await extend(USERS.viewer, day(9)), '42501');
    assert.equal(await extend(USERS.editor, day(9), 'x'), 'reason:change_reason_required');
    assert.equal(await extend(USERS.editor, day(7)), 'reason:approach_deadline');
    assert.equal(await extend(USERS.editor, day(9)), 'ok 1', 'only the approach with a deadline');
    const { rows } = await h.pg.query(
      'select respond_by::text, deadline_note from public.supplier_approaches where id = $1',
      [approach],
    );
    assert.deepEqual(rows, [{ respond_by: day(9), deadline_note: 'ביקשו עוד זמן' }]);
  });

  it('opens the offer to staff once the deadline has passed', async () => {
    await h.pg.exec(`update public.supplier_approaches
      set approached_on = current_date - 9, respond_by = current_date - 1
      where id = '${approach}'`);
    for (const user of [USERS.editor, USERS.auditor]) {
      const open = (await staffView(user)).find((r) => r.supplierId === SUPPLIER) ?? {};
      const answered = open.answer as Row;
      assert.equal(answered.offerAmount, 120000.5);
      assert.equal(answered.filePath, offerFile());
    }
  });

  it('closes approaches of a cancelled request', async () => {
    await h.pg.exec(`update public.engagement_requests set status = 'cancelled'
      where id = '${REQUEST}'`);
    assert.equal(await record(USERS.editor), 'reason:approach_closed');
  });
});

describe('engagement shortlist through the routes', () => {
  let h: Harness;
  let request = '';
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    const init = {
      method: 'POST',
      body: JSON.stringify({
        unitId: '20000000-0000-0000-0000-000000000001',
        subject: 'ייעוץ ארגוני',
        estimatedValue: 120000,
        valueIncludesVat: false,
        requestedExemption: null,
      }),
    };
    const response = await h.request('/engagements/create', await h.token(USERS.editor), init);
    request = ((await response.json()) as { id: string }).id;
  });
  after(async () => {
    await h.close();
  });

  async function outcome(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/approaches/${path}`, await h.token(user), init);
    const json = (await response.json()) as { count?: number; code?: string } | Row[];
    if (response.ok) return Array.isArray(json) ? json : `ok ${String(json.count)}`;
    return (json as { code: string }).code;
  }
  const approach = (user: string) =>
    outcome(user, 'record', {
      request,
      suppliers: [SUPPLIER, OTHER_SUPPLIER],
      channel: 'email',
      respondBy: null,
    });
  const last = (user: string, suppliers: string[]) => outcome(user, 'last', { suppliers });

  it('records each supplier once per request and blocks other units', async () => {
    assert.equal(await approach(USERS.editor), 'ok 2');
    assert.equal(await approach(USERS.manager), 'ok 0');
    assert.equal(await approach(USERS.viewer), '42501');
    assert.equal(await approach(USERS.otherViewer), '42501');
  });

  it('shows anyone only the last approach date', async () => {
    const rows = (await last(USERS.otherViewer, [SUPPLIER, OTHER_SUPPLIER])) as Row[];
    assert.equal(rows.length, 2);
    assert.deepEqual(Object.keys(rows[0] ?? {}).sort(), ['lastOn', 'supplierId']);
    const many = Array.from({ length: 51 }, () => SUPPLIER);
    assert.equal(await last(USERS.viewer, many), '22023');
    assert.equal(await last(USERS.pending, [SUPPLIER]), '42501');
  });
});
