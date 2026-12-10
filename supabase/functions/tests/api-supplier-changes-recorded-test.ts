import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { ACCESS_FIXTURE, SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import {
  BARE,
  CHANGE_FIXTURE,
  NEIGHBOUR,
  PHONE,
  RETIRED,
  TRADER,
  type ChangeInput,
} from '../../tests/supplier-change-fixture.ts';
import { compact, type Outcome } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { recording, stable, replayDay } from './golden-support.ts';

replayDay('api-supplier-changes');

// The supplier change routes for every role, against what the dropped check_, submit_ and
// decide_supplier_change answered and left in the same state (golden-support.ts, recording();
// each old call ran in a transaction that was rolled back after its rows were read).

const g = recording('api-supplier-changes');

const STATUS_CODE: Record<number, string> = { 400: '22023', 403: '42501', 404: 'P0002' };
const MISSING = '41000000-0000-0000-0000-0000000000ff';

const CHANGES: [string, ChangeInput][] = [
  ['rename with reason', { supplier_id: TRADER, kind: 'rename', value: 'דנה כהן', reason: 'כתיב' }],
  ['rename without reason', { supplier_id: TRADER, kind: 'rename', value: 'דנה כהן יעוץ' }],
  ['red rename', { supplier_id: TRADER, kind: 'rename', value: 'א', reason: 'שם קצר' }],
  ['kind', { supplier_id: NEIGHBOUR, kind: 'entity_kind', value: 'company', reason: 'רשם' }],
  ['kind without reason', { supplier_id: NEIGHBOUR, kind: 'entity_kind', value: 'partnership' }],
  ['new phone', { supplier_id: BARE, kind: 'contact', contact_kind: 'phone', value: '02-5000000' }],
  [
    'phone with spaces',
    { supplier_id: BARE, kind: 'contact', contact_kind: 'phone', value: ' 02-5000001 ' },
  ],
  [
    'replaced phone',
    {
      supplier_id: SUPPLIER,
      kind: 'contact',
      contact_kind: 'phone',
      contact_id: PHONE,
      value: '02-6292222',
      reason: 'עודכן',
    },
  ],
  [
    'removed phone',
    { supplier_id: SUPPLIER, kind: 'contact', contact_kind: 'phone', contact_id: PHONE, value: '' },
  ],
  ['inactive supplier', { supplier_id: RETIRED, kind: 'rename', value: 'ספק', reason: 'כתיב' }],
  ['unknown supplier', { supplier_id: MISSING, kind: 'rename', value: 'ספק', reason: 'כתיב' }],
];

describe('supplier change routes answer as the SQL functions did', () => {
  let h: Harness;
  before(async () => {
    h = await harness(ACCESS_FIXTURE + CHANGE_FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  let contacts = 0;

  /** Suppliers, contacts and change requests, without ids and times. */
  async function rows() {
    const tables = [
      `select display_name, entity_kind, review_status from public.suppliers`,
      `select supplier_id, kind, value, status, is_primary from public.supplier_contacts`,
      `select supplier_id, change_kind, contact_kind, contact_id, old_value, new_value, reason,
        checks, outcome, status, decided_by, decision_note, created_by, origin
      from public.supplier_change_requests`,
    ];
    const read = await Promise.all(tables.map((sql) => h.pg.query(sql)));
    return read.map(({ rows: found }) => found.map((row) => JSON.stringify(row)).sort());
  }

  /** Which statuses the routes left, so a run that refused everything fails. */
  async function statuses() {
    const { rows: found } = await h.pg.query<{ status: string }>(
      'select distinct status from public.supplier_change_requests order by status',
    );
    return found.map((row) => row.status);
  }

  /** The old function's answer and the rows it leaves, then everything rolled back. */
  async function old(user: string, sql: string, args: unknown[]): Promise<Outcome> {
    const key = `${String(g.next())} ${user}`;
    return (await g.was(key, async () => compact(await liveOld(user, sql, args)))) as Outcome;
  }
  async function liveOld(user: string, sql: string, args: unknown[]) {
    await h.pg.exec('begin');
    await h.pg.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: user, role: 'authenticated', email: `${user}@example.test` }),
    ]);
    await h.pg.exec('savepoint attempt; set local role authenticated');
    let answer: unknown;
    try {
      const { rows: result } = await h.pg.query<{ v: unknown }>(sql, args);
      answer = result[0]?.v ?? 'ok';
      await h.pg.exec('reset role');
    } catch (error) {
      await h.pg.exec('rollback to savepoint attempt');
      const { code, message } = error as { code?: string; message: string };
      answer = /^(invalid|reason):/u.test(message) ? message : String(code);
    }
    const left = await rows();
    await h.pg.exec('rollback');
    return { answer, left };
  }
  async function now(user: string, path: string, body: unknown): Promise<Outcome> {
    return stable(compact(await liveNow(user, path, body))) as Outcome;
  }
  async function liveNow(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/suppliers/${path}`, await h.token(user), init);
    let answer: unknown;
    if (response.status === 204) answer = 'ok';
    else if (response.ok) answer = await response.json();
    else {
      const { message } = (await response.json()) as { message: string };
      answer = /^(invalid|reason):/u.test(message) ? message : STATUS_CODE[response.status];
    }
    return { answer, left: await rows() };
  }
  const withoutId = (answer: unknown) => {
    if (typeof answer !== 'object' || answer === null) return answer;
    const { request_id: _, ...rest } = answer as Record<string, unknown>;
    return rest;
  };

  it('checks a change the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const [name, change] of CHANGES) {
        const sql = 'select public.check_supplier_change($1::jsonb) as v';
        const before = await old(user, sql, [JSON.stringify(change)]);
        const after = await now(user, 'check-change', { change });
        assert.deepEqual(after, before, `${role}: ${name}`);
      }
    }
  });

  // Last to first, so an editor saves before an admin has made the same change.
  it('saves a change the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS).reverse()) {
      for (const [name, change] of CHANGES) {
        const sql = 'select public.submit_supplier_change($1::jsonb) as v';
        const before = await old(user, sql, [JSON.stringify(change)]);
        const after = await now(user, 'submit-change', { change });
        assert.deepEqual(withoutId(after.answer), withoutId(before.answer), `${role}: ${name}`);
        assert.deepEqual(after.left, before.left, `${role}: ${name}`);
      }
    }
    assert.deepEqual(await statuses(), ['applied', 'approved', 'pending']);
  });

  /** A waiting change: removing a fresh contact of SUPPLIER, or NEIGHBOUR's kind. */
  async function waiting(by: string, kind: 'contact' | 'entity_kind') {
    if (kind === 'entity_kind') {
      const { rows: found } = await h.pg.query<{ id: string }>(
        `insert into public.supplier_change_requests (supplier_id, change_kind, old_value,
          new_value, checks, outcome, status, created_by)
        select id, 'entity_kind', entity_kind,
          case entity_kind when 'company' then 'partnership' else 'company' end,
          '[]', 'yellow', 'pending', $2 from public.suppliers where id = $1 returning id`,
        [NEIGHBOUR, by],
      );
      return found[0]?.id ?? '';
    }
    // A fixed id, so the recorded rows keep their order on every run.
    const contact = `4b000000-0000-0000-0000-${String(++contacts).padStart(12, '0')}`;
    await h.pg.query(
      `insert into public.supplier_contacts (id, supplier_id, kind, value) values ($1, $2, 'email', $3)`,
      [contact, SUPPLIER, `${contact.slice(-8)}@example.test`],
    );
    const { rows: found } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_change_requests (supplier_id, change_kind, contact_kind,
        contact_id, old_value, new_value, checks, outcome, status, created_by)
      select supplier_id, 'contact', kind, id, value, null, '[]', 'yellow', 'pending', $2
      from public.supplier_contacts where id = $1 returning id`,
      [contact, by],
    );
    return found[0]?.id ?? '';
  }

  // Not the same on purpose: a change the caller may not even read is not found for them,
  // where the old function said they may not decide it.
  const hidden = (role: string, kind: string, owner: string) =>
    kind === 'entity_kind' && (role === 'editor' || role === 'manager') && owner !== role;

  const DECISIONS = [
    { approve: true, note: null },
    { approve: false, note: 'לא נכון' },
    { approve: false, note: null },
  ];
  const decideCases = Object.keys(USERS).flatMap((role) =>
    (['contact', 'entity_kind'] as const).flatMap((kind) =>
      [role, 'admin'].flatMap((owner) =>
        DECISIONS.map((decision) => ({ role, kind, owner, decision })),
      ),
    ),
  );

  it('decides a change the same way for every role and owner', async () => {
    for (const { role, kind, owner, decision } of decideCases) {
      const user = USERS[role as keyof typeof USERS];
      const request = await waiting(USERS[owner as keyof typeof USERS], kind);
      const label = `${role}, ${kind} by ${owner}, ${JSON.stringify(decision)}`;
      const sql = 'select public.decide_supplier_change($1::uuid, $2, $3)';
      const before = await old(user, sql, [request, decision.approve, decision.note]);
      const after = await now(user, 'decide-change', { request, ...decision });
      if (hidden(role, kind, owner)) {
        assert.equal(before.answer, '42501', label);
        assert.equal(after.answer, 'reason:already_decided', label);
      } else assert.deepEqual(after.answer, before.answer, label);
      assert.deepEqual(after.left, before.left, label);
    }
    assert.deepEqual(await statuses(), ['applied', 'approved', 'pending', 'rejected']);
  });

  it('refuses to decide a decided or unknown change', async () => {
    const request = await waiting(USERS.editor, 'contact');
    await now(USERS.admin, 'decide-change', { request, approve: true, note: null });
    for (const target of [request, MISSING]) {
      const sql = 'select public.decide_supplier_change($1::uuid, $2, $3)';
      const before = await old(USERS.admin, sql, [target, true, null]);
      const after = await now(USERS.admin, 'decide-change', {
        request: target,
        approve: true,
        note: null,
      });
      assert.deepEqual(after, before);
    }
  });
});
