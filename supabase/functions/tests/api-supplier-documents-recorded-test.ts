import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import { PEOPLE, SUPPLIER_DOCUMENT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-supplier-documents');

// supplier_document_queue and decide_supplier_document against the new routes, for every role.
// Deleted with the old functions a week after the site switch.

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const ROLES = { ...USERS, supplier: PEOPLE.owner };
const TABLES = [
  `select supplier_id, kind, status, valid_until, reviewed_by, reviewed_at is not null as reviewed,
    review_note from public.supplier_documents`,
];

const DECISIONS = [
  { approve: true, note: ' תקין ', correctedUntil: null },
  { approve: true, note: null, correctedUntil: '2032-02-02' },
  { approve: true, note: null, correctedUntil: '2020-01-01' },
  { approve: true, note: null, correctedUntil: '2026-13-45' },
  { approve: true, note: null, correctedUntil: '' },
  { approve: false, note: 'לא קריא', correctedUntil: null },
  { approve: false, note: ' x ', correctedUntil: null },
  { approve: false, note: 'לא קריא', correctedUntil: '2020-01-01' },
  { approve: null, note: 'בדוק', correctedUntil: null },
];

describe('supplier document routes answer as the SQL functions did', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(SUPPLIER_DOCUMENT_FIXTURE);
    p = recorded('api-supplier-documents', parity(h, TABLES));
  });
  after(async () => {
    await h.close();
  });

  // Fixed file names keep the recorded row order the same in every run.
  let files = 0;
  /** A waiting insurance document of SUPPLIER, or one already decided. */
  async function fresh(status: 'pending' | 'rejected') {
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_documents (supplier_id, kind, storage_path, valid_until, status,
        reviewed_at, review_note) values ($1, 'insurance', $2, '2030-06-01', $3,
        case when $3 = 'pending' then null else now() end,
        case when $3 = 'pending' then null else 'לא תקין' end) returning id`,
      [SUPPLIER, `${SUPPLIER}/file-${String(++files)}.pdf`, status],
    );
    return rows[0]?.id ?? '';
  }

  it('reads the queue the same way for every role', async () => {
    for (const [role, user] of Object.entries(ROLES)) {
      const before = await p.old(user, 'select public.supplier_document_queue() as v', []);
      const after = await p.route(user, '/documents/queue');
      assert.deepEqual(after, before, role);
    }
  });

  it('decides a document the same way for every role', async () => {
    for (const [role, user] of Object.entries(ROLES)) {
      for (const decision of DECISIONS) {
        for (const state of ['pending', 'rejected', 'missing'] as const) {
          const document = state === 'missing' ? MISSING : await fresh(state);
          const label = `${role}, ${state}, ${JSON.stringify(decision)}`;
          const sql = 'select public.decide_supplier_document($1::uuid, $2, $3, $4)';
          const args = [document, decision.approve, decision.note, decision.correctedUntil];
          const before = await p.old(user, sql, args);
          const after = await p.route(user, '/documents/decide', { document, ...decision });
          assert.deepEqual(after, before, label);
        }
      }
    }
    const { rows } = await h.pg.query<{ status: string }>(
      'select distinct status from public.supplier_documents order by status',
    );
    assert.deepEqual(
      rows.map((row) => row.status),
      ['approved', 'pending', 'rejected', 'replaced'],
    );
  });
});
