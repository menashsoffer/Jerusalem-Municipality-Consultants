import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1, USERS } from '../../tests/access-fixture.ts';
import { OTHER_SUPPLIER, SUPPLIER_ACCOUNT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// POST /approaches/record and /approaches/extend for every role: the expected outcome of
// each step and the approaches left in the table, written out as literal tables.

const REQ = '50000000-0000-0000-0000-0000000000a1';

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });

describe('approach record and extend routes by role', () => {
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
      update public.engagement_requests set status = 'submitted' where id = '${REQ}';`),
  );
  after(async () => {
    await h.close();
  });

  async function call(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/approaches/${path}`, await h.token(user), init);
    const json = (await response.json()) as { message?: string; count?: number };
    if (response.ok) return `ok ${String(json.count)}`;
    const keyed = /^(invalid|reason):/u.test(json.message ?? '');
    return keyed ? (json.message ?? '') : String(response.status);
  }
  const record = (user: string, ...[suppliers, channel, due]: [string[], string, string | null]) =>
    call(user, 'record', { request: REQ, suppliers, channel, respondBy: due });
  const extend = (user: string, due: string, reason: string) =>
    call(user, 'extend', { request: REQ, respondBy: due, reason });
  async function approaches() {
    const { rows } = await h.pg.query<Record<string, unknown>>(
      `select supplier_id, channel, approached_on::text, respond_by::text, deadline_note
      from public.supplier_approaches where request_id = $1 order by supplier_id`,
      [REQ],
    );
    return rows;
  }
  const STAFF = ['admin', 'manager', 'editor'];
  const deadline = 'reason:approach_deadline';

  it('records approaches with a deadline, for staff of the unit only', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const staff = STAFF.includes(role);
      const steps = [
        await record(user, [SUPPLIER], 'portal', day(0)),
        await record(user, [SUPPLIER], 'portal', day(91)),
        await record(user, [SUPPLIER], 'portal', '2026-02-30'),
        await record(user, [SUPPLIER], 'portal', null),
        await record(user, [SUPPLIER, OTHER_SUPPLIER, SUPPLIER], 'portal', day(7)),
        await record(user, [SUPPLIER], 'email', null),
      ];
      const refused = [deadline, deadline, deadline, '403', '403', '403'];
      const allowed = [deadline, deadline, deadline, deadline, 'ok 2', 'ok 0'];
      assert.deepEqual(steps, staff ? allowed : refused, role);
      const rows = await approaches();
      assert.deepEqual(
        rows,
        staff
          ? [SUPPLIER, OTHER_SUPPLIER].map((supplier) => ({
              supplier_id: supplier,
              channel: 'portal',
              approached_on: day(0),
              respond_by: day(7),
              deadline_note: null,
            }))
          : [],
        role,
      );
      await h.pg.exec('delete from public.supplier_approaches');
    }
  });

  it('records an email approach without a deadline, once for each supplier', async () => {
    assert.equal(await record(USERS.editor, [SUPPLIER], 'email', null), 'ok 1');
    assert.equal(await record(USERS.manager, [SUPPLIER], 'email', null), 'ok 0');
    const [row] = await approaches();
    assert.deepEqual([row?.channel, row?.respond_by], ['email', null]);
  });

  it('records each supplier once per request and blocks other units', async () => {
    const both = [SUPPLIER, OTHER_SUPPLIER];
    assert.equal(await record(USERS.editor, both, 'email', null), 'ok 2');
    assert.equal(await record(USERS.manager, both, 'email', null), 'ok 0');
    assert.equal(await record(USERS.viewer, both, 'email', null), '403');
    assert.equal(await record(USERS.otherViewer, both, 'email', null), '403');
    assert.equal((await approaches()).length, 2);
  });

  it('refuses a closed request for every role', async () => {
    await h.pg.exec(`update public.engagement_requests set status = 'cancelled'
      where id = '${REQ}'`);
    for (const [role, user] of Object.entries(USERS)) {
      const outcome = await record(user, [SUPPLIER], 'email', null);
      assert.equal(outcome, STAFF.includes(role) ? 'reason:approach_closed' : '403', role);
    }
    assert.deepEqual(await approaches(), []);
  });

  it('moves deadlines only forward, with a reason, for staff of the unit', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      await h.pg.exec(`insert into public.supplier_approaches (request_id, supplier_id,
        approached_on, channel, respond_by) values ('${REQ}', '${SUPPLIER}', '${day(0)}',
        'portal', '${day(7)}'), ('${REQ}', '${OTHER_SUPPLIER}', '${day(0)}', 'email', null)`);
      const steps = [
        await extend(user, day(9), 'ab'),
        await extend(user, day(5), 'ביקשו עוד זמן'),
        await extend(user, day(9), ' ביקשו עוד זמן '),
      ];
      const staff = STAFF.includes(role);
      const allowed = ['reason:change_reason_required', deadline, 'ok 1'];
      assert.deepEqual(steps, staff ? allowed : ['403', '403', '403'], role);
      const [moved, email] = await approaches();
      assert.equal(moved?.respond_by, staff ? day(9) : day(7), role);
      assert.equal(moved.deadline_note, staff ? 'ביקשו עוד זמן' : null, role);
      assert.equal(email?.respond_by, null, 'an approach without a deadline stays so');
      await h.pg.exec('delete from public.supplier_approaches');
    }
  });

  it('refuses to move deadlines when none is running, for every role', async () => {
    await h.pg.exec(`insert into public.supplier_approaches (request_id, supplier_id,
      approached_on, channel) values ('${REQ}', '${SUPPLIER}', '${day(0)}', 'email')`);
    for (const [role, user] of Object.entries(USERS)) {
      const outcome = await extend(user, day(9), 'ביקשו עוד זמן');
      assert.equal(outcome, STAFF.includes(role) ? 'reason:approach_closed' : '403', role);
    }
  });
});
