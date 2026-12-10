// The supplier area written and read as the signed-in user, as the api function does (#408):
// the insert triggers, column grants and policies on supplier_change_requests and
// supplier_documents carry the rules of portal_propose_change and portal_save_document, and the
// new definer helpers check their caller themselves.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { OTHER_SUPPLIER, PEOPLE, SUPPLIER_DOCUMENT_FIXTURE } from './supplier-account-fixture.ts';

const DENIED = { code: '42501' };
const UNAVAILABLE = { code: 'P0002', message: 'reason:supplier_unavailable' };
const PROPOSE = `insert into public.supplier_change_requests
  (supplier_id, change_kind, new_value, reason, origin) values ($1, 'rename', $2, $3, 'supplier')`;
const UPLOAD = `insert into public.supplier_documents (supplier_id, kind, storage_path, valid_until)
  values ($1, 'insurance', $2, '2030-01-01')`;

describe('the supplier area as the user', () => {
  let db: PGlite;
  const run = <T>(user: string | null, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_DOCUMENT_FIXTURE);
    await db.query(
      `insert into storage.objects (bucket_id, name) values ('supplier-documents', $1),
        ('supplier-documents', $2)`,
      [`${SUPPLIER}/up.pdf`, `${OTHER_SUPPLIER}/theirs.pdf`],
    );
  });
  after(async () => {
    await db.close();
  });

  it('stamps a direct proposal with what the database decides', async () => {
    await run(PEOPLE.owner, PROPOSE, [SUPPLIER, '  שם חדש לחברה ', 'מיזוג עם חברה אחרת']);
    const { rows } = await db.query<Record<string, unknown>>(
      `select status, origin, outcome, new_value, old_value, created_by, account_id is not null as
        account, jsonb_typeof(checks) as checks from public.supplier_change_requests
        where origin = 'supplier'`,
    );
    assert.deepEqual(rows[0], {
      status: 'pending',
      origin: 'supplier',
      outcome: rows[0]?.outcome,
      new_value: 'שם חדש לחברה',
      old_value: rows[0]?.old_value,
      created_by: PEOPLE.owner,
      account: true,
      checks: 'array',
    });
    assert.notEqual(rows[0].old_value, null);
    await assert.rejects(run(PEOPLE.owner, PROPOSE, [SUPPLIER, 'שם אחר לגמרי', 'סיבה נוספת']), {
      code: '23505',
      message: 'reason:proposal_pending',
    });
  });

  it('refuses a proposal for another supplier, a waiting link and staff as a supplier', async () => {
    await assert.rejects(
      run(PEOPLE.owner, PROPOSE, [OTHER_SUPPLIER, 'שם זר', 'סיבה']),
      UNAVAILABLE,
    );
    await assert.rejects(run(PEOPLE.waiting, PROPOSE, [SUPPLIER, 'שם זר', 'סיבה']), UNAVAILABLE);
    await assert.rejects(run(USERS.admin, PROPOSE, [SUPPLIER, 'שם זר', 'סיבה']), UNAVAILABLE);
    await assert.rejects(run(null, PROPOSE, [SUPPLIER, 'שם זר', 'סיבה']), DENIED);
  });

  it('refuses a direct proposal that sets status, checks, outcome or author', async () => {
    const forged: [string, string][] = [
      ['status', "'approved'"],
      ['outcome', "'green'"],
      ['checks', "'[]'"],
      ['created_by', 'null'],
      ['account_id', 'null'],
    ];
    for (const [column, value] of forged) {
      const sql = `insert into public.supplier_change_requests
        (supplier_id, change_kind, new_value, origin, ${column})
        values ($1, 'rename', 'שם', 'supplier', ${value})`;
      await assert.rejects(run(PEOPLE.owner, sql, [SUPPLIER]), DENIED, column);
    }
  });

  it('shows a supplier no proposal row, only its own through the helper', async () => {
    const direct = await run(PEOPLE.owner, 'select * from public.supplier_change_requests');
    assert.equal(direct.rows.length, 0);
    const mine = await run<{ v: unknown[] }>(
      PEOPLE.owner,
      'select private.portal_changes_read($1) as v',
      [SUPPLIER],
    );
    assert.equal(mine.rows[0]?.v.length, 1);
  });

  it('keeps the staff insert as it was', async () => {
    const staff = `insert into public.supplier_change_requests
      (supplier_id, change_kind, new_value, reason) values ($1, 'rename', 'שם צוות חדש', 'תיקון שם')`;
    await run(USERS.admin, staff, [SUPPLIER]);
    const { rows } = await db.query<{ origin: string; status: string }>(
      "select origin, status from public.supplier_change_requests where new_value = 'שם צוות חדש'",
    );
    assert.deepEqual(rows[0], { origin: 'staff', status: 'approved' });
  });

  it('saves a direct upload and replaces the earlier waiting one', async () => {
    await run(PEOPLE.owner, UPLOAD, [SUPPLIER, `${SUPPLIER}/up.pdf`]);
    const { rows } = await db.query<{ storage_path: string; status: string; account: boolean }>(
      `select storage_path, status, account_id is not null as account
       from public.supplier_documents where kind = 'insurance' order by storage_path`,
    );
    assert.deepEqual(
      rows.map((r) => [r.storage_path, r.status, r.account]),
      [
        [`${SUPPLIER}/new.pdf`, 'replaced', false],
        [`${SUPPLIER}/old.pdf`, 'approved', false],
        [`${SUPPLIER}/up.pdf`, 'pending', true],
      ],
    );
  });

  it('refuses a bad upload: other supplier, folder, file, kind, date and reviewer fields', async () => {
    await assert.rejects(
      run(PEOPLE.owner, UPLOAD, [OTHER_SUPPLIER, `${OTHER_SUPPLIER}/theirs.pdf`]),
      UNAVAILABLE,
    );
    await assert.rejects(run(PEOPLE.owner, UPLOAD, [SUPPLIER, `${OTHER_SUPPLIER}/theirs.pdf`]), {
      message: 'reason:file_required',
    });
    await assert.rejects(run(PEOPLE.owner, UPLOAD, [SUPPLIER, `${SUPPLIER}/none.pdf`]), {
      message: 'reason:file_required',
    });
    const odd = (kind: string, until: string) =>
      run(
        PEOPLE.owner,
        `insert into public.supplier_documents (supplier_id, kind, storage_path, valid_until)
         values ($1, '${kind}', $2, '${until}')`,
        [SUPPLIER, `${SUPPLIER}/up.pdf`],
      );
    await assert.rejects(odd('passport', '2030-01-01'), { message: 'reason:bad_choice' });
    await assert.rejects(odd('insurance', '2020-01-01'), { message: 'reason:date_invalid' });
    const forged: [string, string][] = [
      ['status', "'approved'"],
      ['reviewed_by', 'null'],
      ['review_note', "'x'"],
      ['account_id', 'null'],
    ];
    for (const [column, value] of forged) {
      const sql = `insert into public.supplier_documents
        (supplier_id, kind, storage_path, valid_until, ${column})
        values ($1, 'insurance', $2, '2030-01-01', ${value})`;
      await assert.rejects(
        run(PEOPLE.owner, sql, [SUPPLIER, `${SUPPLIER}/up.pdf`]),
        DENIED,
        column,
      );
    }
  });

  it('shows a supplier no document row, only its own through the helper', async () => {
    const direct = await run(PEOPLE.owner, 'select * from public.supplier_documents');
    assert.equal(direct.rows.length, 0);
    const own = await run<{ v: { documents: { reviewed_by?: unknown }[] } }>(
      PEOPLE.owner,
      'select private.portal_documents_read($1) as v',
      [SUPPLIER],
    );
    assert.equal(own.rows[0]?.v.documents.length, 3);
    assert.equal(
      own.rows[0].v.documents.some((d) => 'reviewed_by' in d),
      false,
    );
    await assert.rejects(
      run(PEOPLE.otherOwner, 'select private.portal_documents_read($1)', [SUPPLIER]),
      UNAVAILABLE,
    );
  });

  it('refuses the new definer helpers to the wrong caller', async () => {
    const calls = [
      `select private.portal_supplier_read('${SUPPLIER}')`,
      `select private.portal_changes_read('${SUPPLIER}')`,
      `select private.portal_documents_read('${SUPPLIER}')`,
      `select private.portal_document_saved('${SUPPLIER}/up.pdf')`,
    ];
    for (const user of [null, PEOPLE.otherOwner, PEOPLE.waiting, USERS.admin]) {
      for (const sql of calls) {
        await assert.rejects(
          run(user, sql),
          (e: { code?: string; message: string }) =>
            e.code === '42501' || e.message === 'reason:supplier_unavailable',
        );
      }
    }
    // The trigger helpers answer only inside the insert trigger, even for a valid caller.
    const triggers = [
      'select private.stage_supplier_change(null::public.supplier_change_requests)',
      'select private.stage_document(null::public.supplier_documents)',
    ];
    for (const user of [null, PEOPLE.owner, USERS.admin]) {
      for (const sql of triggers) await assert.rejects(run(user, sql), DENIED, sql);
    }
  });

  it('has dropped the old functions (#487)', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc where pronamespace = 'public'::regnamespace
       and proname in ('portal_supplier', 'portal_changes', 'portal_propose_change',
         'portal_documents', 'portal_save_document')`,
    );
    assert.equal(rows[0]?.n, 0);
  });
});
