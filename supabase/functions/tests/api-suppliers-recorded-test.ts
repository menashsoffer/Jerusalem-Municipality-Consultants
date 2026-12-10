import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { as } from '../../tests/pglite.ts';
import { harness, type Harness } from './api-support.ts';
import { recording, stable, replayDay } from './golden-support.ts';

replayDay('api-suppliers');

// The supplier status and cancel routes for every role, against what the dropped
// set_supplier_status and cancel_supplier_change did to an identical row: same outcome, same
// row (golden-support.ts, recording()).

const g = recording('api-suppliers');

const OLD = '40000000-0000-0000-0000-0000000000c1';
const NEW = '40000000-0000-0000-0000-0000000000c2';
const MERGED = '40000000-0000-0000-0000-0000000000c3';
const STATUS_CODE: Record<number, string> = { 400: '22023', 403: '42501', 404: 'P0002' };
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' });

interface Change {
  active: boolean;
  reason?: string;
  source?: string;
  changedOn?: string;
}

const CHANGES: [string, Change][] = [
  [
    'inactive with reason',
    { active: false, reason: ' סגר את העסק ', source: '', changedOn: today },
  ],
  ['inactive with source', { active: false, reason: 'פשט רגל', source: 'רשם', changedOn: today }],
  ['inactive without reason', { active: false, changedOn: today }],
  ['inactive without date', { active: false, reason: 'פשט רגל' }],
  ['inactive in the future', { active: false, reason: 'פשט רגל', changedOn: '2999-01-01' }],
  ['active again', { active: true, reason: 'נשאר', changedOn: today }],
];

describe('supplier status and change cancel routes answer as the SQL functions did', () => {
  let h: Harness;
  before(async () => {
    h = await harness();
    await h.pg.exec(`insert into public.suppliers (id, display_name, status, merged_into_id)
      values ('${OLD}', 'ספק ישן', 'active', null), ('${NEW}', 'ספק חדש', 'active', null),
      ('${MERGED}', 'ספק שמוזג', 'merged', '${OLD}')`);
  });
  after(async () => {
    await h.close();
  });

  async function old(user: string, sql: string, args: unknown[]) {
    try {
      await as(h.pg, user, () => h.pg.query(sql, args));
      return 'ok';
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return /^(invalid|reason):/u.test(message) ? message : String(code);
    }
  }
  async function now(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/suppliers/${path}`, await h.token(user), init);
    if (response.ok) return 'ok';
    const { message } = (await response.json()) as { message: string };
    if (/^(invalid|reason):/u.test(message)) return message;
    return STATUS_CODE[response.status] ?? message;
  }
  async function statusRow(id: string) {
    const { rows } = await h.pg.query<{ status: string }>(
      `select status, status_reason, status_source, status_changed_on::text as changed_on
      from public.suppliers where id = $1`,
      [id],
    );
    return rows[0];
  }

  it('changes a status the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const [name, change] of CHANGES) {
        const sql = 'select public.set_supplier_status($1, $2::jsonb)';
        const [before, row] = (await g.was(`${role}: ${name}`, async () => [
          await old(user, sql, [OLD, JSON.stringify(change)]),
          await statusRow(OLD),
        ])) as [string, unknown];
        const after = await now(user, 'status', { supplier: NEW, ...change });
        assert.equal(after, before, `${role}: ${name}`);
        assert.deepEqual(stable(await statusRow(NEW)), row, `${role}: ${name}`);
      }
    }
  });

  it('refuses a merged or unknown supplier the same way', async () => {
    const missing = '40000000-0000-0000-0000-0000000000ff';
    for (const [name, target] of Object.entries({ merged: MERGED, missing })) {
      const change = { active: true };
      const sql = 'select public.set_supplier_status($1, $2::jsonb)';
      const before = await g.was(name, () =>
        old(USERS.admin, sql, [target, JSON.stringify(change)]),
      );
      assert.equal(await now(USERS.admin, 'status', { supplier: target, ...change }), before);
    }
    assert.equal((await statusRow(MERGED))?.status, 'merged');
  });

  async function changeRequest(by: string, status: string, origin = 'staff') {
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_change_requests (supplier_id, change_kind, new_value, checks,
        outcome, status, origin, created_by)
      values ($1, 'rename', 'שם חדש', '[]', 'green', $2, $3, $4) returning id`,
      [OLD, status, origin, by],
    );
    return rows[0]?.id ?? '';
  }
  async function requestStatus(id: string) {
    const { rows } = await h.pg.query<{ status: string }>(
      'select status from public.supplier_change_requests where id = $1',
      [id],
    );
    return rows[0]?.status;
  }

  it('cancels a staff change the same way for every role and owner', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const [mine, owner] of [
        ['self', user],
        ['admin', USERS.admin],
      ] as const) {
        for (const status of ['pending', 'approved']) {
          const [a, b] = [await changeRequest(owner, status), await changeRequest(owner, status)];
          const label = `${role}, owner ${mine}, ${status}`;
          const sql = 'select public.cancel_supplier_change($1)';
          const [before, left] = (await g.was(label, async () => [
            await old(user, sql, [a]),
            await requestStatus(a),
          ])) as [string, string];
          const after = await now(user, 'cancel-change', { request: b });
          assert.equal(after, before, label);
          assert.equal(await requestStatus(b), left, label);
        }
      }
    }
  });

  it('leaves a supplier proposal to the old function', async () => {
    const proposal = await changeRequest(USERS.editor, 'pending', 'supplier');
    assert.equal(
      await now(USERS.editor, 'cancel-change', { request: proposal }),
      'reason:already_decided',
    );
    assert.equal(await requestStatus(proposal), 'pending');
  });
});
