import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { as } from '../../tests/pglite.ts';
import { harness, type Harness } from './api-support.ts';

// set_supplier_status and cancel_supplier_change against the new routes: the old function on
// one row and the route on an identical one, for every role. Same outcome, same row
// (server-layer guide, section 4). Deleted with the old functions a week after the switch.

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

describe('supplier status and change cancel routes match the SQL functions', () => {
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
        const before = await old(user, 'select public.set_supplier_status($1, $2::jsonb)', [
          OLD,
          JSON.stringify(change),
        ]);
        const after = await now(user, 'status', { supplier: NEW, ...change });
        assert.equal(after, before, `${role}: ${name}`);
        assert.deepEqual(await statusRow(NEW), await statusRow(OLD), `${role}: ${name}`);
      }
    }
  });

  it('refuses a merged or unknown supplier the same way', async () => {
    const missing = '40000000-0000-0000-0000-0000000000ff';
    for (const target of [MERGED, missing]) {
      const change = { active: true };
      const before = await old(USERS.admin, 'select public.set_supplier_status($1, $2::jsonb)', [
        target,
        JSON.stringify(change),
      ]);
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
      for (const owner of [user, USERS.admin]) {
        for (const status of ['pending', 'approved']) {
          const [a, b] = [await changeRequest(owner, status), await changeRequest(owner, status)];
          const before = await old(user, 'select public.cancel_supplier_change($1)', [a]);
          const after = await now(user, 'cancel-change', { request: b });
          const label = `${role}, owner ${owner === user ? 'self' : 'admin'}, ${status}`;
          assert.equal(after, before, label);
          assert.equal(await requestStatus(b), await requestStatus(a), label);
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
