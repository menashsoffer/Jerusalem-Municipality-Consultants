import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import {
  PEOPLE,
  RETIRED_SUPPLIER,
  SUPPLIER_DOCUMENT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-supplier-accounts');

// invite_, decide_ and revoke_supplier_account and the link queue and area reads against the
// new routes, for every role. Deleted with the old functions a week after the site switch.

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const ROLES = { ...USERS, supplier: PEOPLE.owner };
// A uuid, or the id-N a recording numbers it as (golden-support.ts).
const UUID = /^([0-9a-f-]{36}|id-\d+)$/u;

const TABLES = [
  `select supplier_id, email, role, created_by, accepted_at from public.supplier_invites`,
  `select supplier_id, role, status, method, decided_by, decided_at is not null as decided,
    decision_note from public.supplier_accounts`,
];

describe('supplier account routes answer as the SQL functions did', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(SUPPLIER_DOCUMENT_FIXTURE);
    p = recorded('api-supplier-accounts', parity(h, TABLES));
  });
  after(async () => {
    await h.close();
  });

  // Fixed ids keep the recorded row order the same in every run.
  let people = 0;
  /** A link of SUPPLIER for a new person, in the given state. */
  async function fresh(status: 'pending' | 'active' | 'rejected') {
    const person = `4e000000-0000-0000-0000-${String(++people).padStart(12, '0')}`;
    await h.pg.query('insert into auth.users (id) values ($1)', [person]);
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_accounts (user_id, supplier_id, role, status, method,
        proof_path, decided_at, decision_note) values ($1, $2, 'member', $3, 'document', 'p.pdf',
        case when $3 = 'pending' then null else now() end,
        case when $3 = 'rejected' then 'לא תקין' end) returning id`,
      [person, SUPPLIER, status],
    );
    return rows[0]?.id ?? '';
  }
  const normalised = (answer: unknown) =>
    typeof answer === 'string' && UUID.test(answer) ? 'ok' : answer;

  it('invites the same way for every role', async () => {
    const cases: [string, string, string][] = [
      ['known email', SUPPLIER, '  Office@Example.co.il '],
      ['unknown email', SUPPLIER, 'nobody@example.co.il'],
      ['inactive supplier', RETIRED_SUPPLIER, 'closed@example.co.il'],
      ['missing supplier', MISSING, 'office@example.co.il'],
    ];
    for (const [role, user] of Object.entries(ROLES)) {
      for (const [name, supplier, email] of cases) {
        const sql = 'select public.invite_supplier_account($1::uuid, $2) as v';
        const before = await p.old(user, sql, [supplier, email]);
        const after = await p.route(user, '/invite', { supplier, email });
        const { invite_id: id } = (after.answer as { invite_id?: string } | null) ?? {};
        assert.deepEqual(id ? 'ok' : after.answer, normalised(before.answer), `${role}: ${name}`);
        assert.deepEqual(after.left, before.left, `${role}: ${name}`);
      }
    }
  });

  it('returns the same invite for a repeated call', async () => {
    const body = { supplier: SUPPLIER, email: 'OFFICE@example.co.il' };
    const first = (await p.route(USERS.editor, '/invite', body)).answer;
    const again = (await p.route(USERS.manager, '/invite', body)).answer;
    assert.deepEqual(again, first);
  });

  const DECISIONS = [
    { approve: true, note: '  בדוק ' },
    { approve: false, note: 'לא נכון' },
    { approve: false, note: ' x ' },
    { approve: false, note: null },
    { approve: null, note: 'בדוק' },
  ];

  it('decides a link the same way for every role', async () => {
    for (const [role, user] of Object.entries(ROLES)) {
      for (const decision of DECISIONS) {
        for (const state of ['pending', 'active', 'rejected', 'missing'] as const) {
          const account = state === 'missing' ? MISSING : await fresh(state);
          const label = `${role}, ${state}, ${JSON.stringify(decision)}`;
          const sql = 'select public.decide_supplier_account($1::uuid, $2, $3)';
          const before = await p.old(user, sql, [account, decision.approve, decision.note]);
          const after = await p.route(user, '/decide', { account, ...decision });
          assert.deepEqual(after, before, label);
        }
      }
    }
  });

  it('refuses a decision with no approve value as bad_choice', async () => {
    const account = await fresh('pending');
    const after = await p.route(USERS.admin, '/decide', { account });
    assert.equal(after.answer, 'reason:bad_choice');
  });

  it('revokes a link the same way for every role', async () => {
    for (const [role, user] of Object.entries(ROLES)) {
      for (const note of ['לא שייך', ' x ', null]) {
        for (const state of ['pending', 'active', 'rejected', 'missing'] as const) {
          const account = state === 'missing' ? MISSING : await fresh(state);
          const label = `${role}, ${state}, ${String(note)}`;
          const before = await p.old(user, 'select public.revoke_supplier_account($1::uuid, $2)', [
            account,
            note,
          ]);
          const after = await p.route(user, '/revoke', { account, note });
          assert.deepEqual(after, before, label);
        }
      }
    }
  });

  it('reads the link queue and a supplier’s accounts the same way for every role', async () => {
    const statuses: string[] = [];
    for (const [role, user] of Object.entries(ROLES)) {
      const queue = await p.old(user, 'select public.supplier_link_queue() as v', []);
      const read = await p.route(user, '/link-queue');
      assert.deepEqual(read.answer, queue.answer, `${role}: queue`);
      const area = await p.old(user, 'select public.supplier_area_accounts($1) as v', [SUPPLIER]);
      const found = await p.route(user, '/area', { supplier: SUPPLIER });
      assert.deepEqual(found.answer, area.answer, `${role}: area`);
      statuses.push(String(Array.isArray(read.answer)), String(Array.isArray(found.answer)));
    }
    assert.ok(statuses.includes('true'), 'some role reads a queue');
  });
});
