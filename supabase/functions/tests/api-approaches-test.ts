import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import { as } from '../../tests/pglite.ts';
import { PEOPLE, REQUEST, SUPPLIER_ACCOUNT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { addDays, deadlineOk, isSealed, realDay } from '../api/domains/approaches/deadlines.ts';
import { harness, type Harness } from './api-support.ts';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' });

describe('approach deadlines', () => {
  it('knows a real day', () => {
    assert.equal(realDay('2026-02-28'), true);
    assert.equal(realDay('2026-02-30'), false);
    assert.equal(realDay('28/02/2026'), false);
  });

  it('takes tomorrow up to 90 days ahead, after the latest one', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(deadlineOk('2026-11-30', '2026-11-29', null), true);
    assert.equal(deadlineOk('2026-11-29', '2026-11-29', null), false);
    assert.equal(deadlineOk(addDays('2026-11-29', 91), '2026-11-29', null), false);
    assert.equal(deadlineOk('2026-12-05', '2026-11-29', '2026-12-05'), false);
  });

  it('seals until the day after the deadline', () => {
    assert.equal(isSealed('2026-11-29', '2026-11-29'), true);
    assert.equal(isSealed('2026-11-28', '2026-11-29'), false);
    assert.equal(isSealed(null, '2026-11-29'), false);
  });
});

describe('api /approaches', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  async function post(path: string, body: unknown, user: string | null = USERS.editor) {
    const token = user === null ? undefined : await h.token(user);
    return h.request(`/approaches/${path}`, token, { method: 'POST', body: JSON.stringify(body) });
  }
  const recording = { request: REQUEST, suppliers: [SUPPLIER], channel: 'portal' };

  it('refuses a signed-out caller and input of the wrong shape', async () => {
    assert.equal((await post('record', { ...recording, respondBy: null }, null)).status, 401);
    const extra = await post('record', { ...recording, respondBy: null, note: 'x' });
    assert.equal(extra.status, 400);
    assert.equal(
      (await post('record', { ...recording, channel: 'fax', respondBy: null })).status,
      400,
    );
  });

  it('records an approach and a staff answer, and refuses a second answer', async () => {
    const recorded = await post('record', { ...recording, respondBy: addDays(today(), 7) });
    assert.deepEqual(await recorded.json(), { count: 1 });
    const { rows } = await h.pg.query<{ id: string }>(
      'select id from public.supplier_approaches where request_id = $1',
      [REQUEST],
    );
    const answer = {
      approachId: rows[0]?.id,
      receivedOn: today(),
      note: ' במייל ',
      answer: 'offer',
      offerAmount: '1000.5',
      offerIncludesVat: false,
    };
    const saved = await post('answer', answer);
    assert.equal(saved.status, 201);
    const body = (await saved.json()) as Record<string, unknown>;
    assert.deepEqual(
      { ...body, id: 'x' },
      {
        id: 'x',
        answer: 'offer',
        offerAmount: 1000.5,
        offerIncludesVat: false,
        declineReason: null,
        note: 'במייל',
        source: 'staff',
        receivedOn: today(),
      },
    );
    const again = await post('answer', answer);
    assert.equal(again.status, 409);
    assert.equal(((await again.json()) as { message: string }).message, 'reason:approach_answered');
  });

  it('moves a running deadline and says how many moved', async () => {
    const moved = await post('extend', {
      request: REQUEST,
      respondBy: addDays(today(), 9),
      reason: 'ביקשו עוד זמן',
    });
    assert.deepEqual(await moved.json(), { count: 1 });
  });

  it('lists the request with the answer, and refuses input of the wrong shape', async () => {
    const listed = await post('list', { request: REQUEST });
    type Listed = [{ id: string; supplierId: string; sealed: boolean; answer: object }];
    const [first] = (await listed.json()) as Listed;
    assert.equal(first.supplierId, SUPPLIER);
    assert.equal(first.sealed, true);
    assert.deepEqual(Object.keys(first.answer).sort(), [
      'answer',
      'createdAt',
      'declineReason',
      'id',
      'receivedOn',
      'source',
    ]);
    assert.equal((await post('list', { request: REQUEST }, null)).status, 401);
    const many = Array.from({ length: 1001 }, () => SUPPLIER);
    assert.equal((await post('last', { suppliers: many })).status, 400);
    const award = { request: REQUEST, approach: first.id, note: null, by: USERS.admin };
    assert.equal((await post('award', award)).status, 400);
  });

  it('shows the last approach dates to staff only', async () => {
    const read = (user: string) =>
      as(h.pg, user, () => h.pg.query('select * from public.supplier_last_approaches'));
    assert.equal((await read(USERS.viewer)).rows.length, 1);
    assert.equal((await read(USERS.pending)).rows.length, 0);
    assert.equal((await read(PEOPLE.owner)).rows.length, 0);
  });
});
