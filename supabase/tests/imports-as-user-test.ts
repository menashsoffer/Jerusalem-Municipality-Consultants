import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, REGISTRY, SUPPLIER, USERS, VERSION } from './access-fixture.ts';
import { as, count, migratedDatabase } from './pglite.ts';

// The rules stage_excel_import, decide_import_rows and apply_import_batch checked inside
// security definer now hold for a direct write too (20261216000000, 20261216000100,
// 20261216000200): by policy, trigger or constraint, and the new definer functions check
// who calls them.

const HASH = 'd'.repeat(64);
const PATH = `excel/${HASH}.xlsx`;
const OTHER = '40000000-0000-0000-0000-0000000000ff';

describe('Excel import rules for direct writes', () => {
  let db: PGlite;
  let batch = '';
  let row = '0';
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
    await db.exec(`insert into storage.objects (bucket_id, name, metadata)
      values ('source-files', '${PATH}', '{"size": 500}')`);
    await as(db, USERS.admin, async () => {
      await db.exec(`insert into public.source_documents (file_name, content_sha256, storage_path)
        values ('a.xlsx', '${HASH}', '${PATH}')`);
      const made = await db.query<{ id: string }>(`insert into public.import_batches
        (script_name, row_count, source_document_id, registry_id, registry_version_id)
        select 'excel_import', 1, id, '${REGISTRY}', '${VERSION}' from public.source_documents
        where content_sha256 = '${HASH}' returning id`);
      batch = made.rows[0]?.id ?? '';
      const staged = await db.query<{ id: number }>(`insert into public.import_rows
        (batch_id, row_number, raw, edited, decision)
        values ('${batch}', 1, '{"a":"b"}', '{"name":"ספק"}', 'hold') returning id`);
      row = String(staged.rows[0]?.id ?? 0);
    });
  });
  after(async () => {
    await db.close();
  });

  const refused = (user: string, sql: string, message: RegExp) =>
    as(db, user, () => assert.rejects(db.exec(sql), message));
  /** A row of the batch; `status` and `error` take the values a decided or failed row has. */
  const insertRow = (edited: string, status = 'pending', error = 'null') =>
    `insert into public.import_rows (batch_id, row_number, raw, edited, decision, status, error)
    values ('${batch}', 9, '{}', '${edited}', 'hold', '${status}', ${error})`;

  it('refuses a write by anyone but an admin', async () => {
    for (const user of [USERS.manager, USERS.editor, USERS.viewer, USERS.auditor]) {
      await refused(
        user,
        `insert into public.source_documents (file_name, content_sha256, storage_path)
        values ('b.xlsx', '${'e'.repeat(64)}', 'excel/${'e'.repeat(64)}.xlsx')`,
        /row-level security|permission denied|Not authorized/,
      );
      await refused(user, insertRow('{}'), /row-level security|permission denied|Not authorized/);
      // The rows are not visible to them, so an update finds and changes nothing.
      await as(db, user, () =>
        db.exec(`update public.import_rows set decision = 'new' where id = ${row}`),
      );
      assert.equal(
        await count(db, `select 1 from public.import_rows where id = ${row} and decision = 'new'`),
        0,
      );
    }
  });

  it('refuses a document with a bad name, path or hash, or without its file', async () => {
    const insert = (name: string, hash: string, path: string) =>
      `insert into public.source_documents (file_name, content_sha256, storage_path)
      values ('${name}', '${hash}', '${path}')`;
    const e = 'e'.repeat(64);
    const bad: [string, RegExp][] = [
      [insert('a.xlsm', e, `excel/${e}.xlsm`), /import_batch_invalid/],
      [insert('=x.xlsx', e, `excel/${e}.xlsx`), /import_batch_invalid/],
      [insert('a.xlsx', 'xyz', `excel/xyz.xlsx`), /import_batch_invalid/],
      [insert('a.xlsx', e, `elsewhere/${e}.xlsx`), /import_batch_invalid/],
      [insert('a.xlsx', e, `excel/${e}.xlsx`), /import_file_missing/],
    ];
    for (const [sql, message] of bad) await refused(USERS.admin, sql, message);
  });

  it('refuses a batch with a bad row count or a mismatched registry and version', async () => {
    const insert = (fields: string, values: string) => `insert into public.import_batches
      (script_name, source_document_id, ${fields}) select 'excel_import', id, ${values}
      from public.source_documents where content_sha256 = '${HASH}'`;
    await refused(USERS.admin, insert('row_count', '0'), /import_batch_invalid/);
    await refused(USERS.admin, insert('row_count', '5001'), /import_batch_invalid/);
    await refused(
      USERS.admin,
      insert('row_count, registry_id', `1, '${REGISTRY}'`),
      /import_registry_invalid/,
    );
    await refused(
      USERS.admin,
      insert('row_count, registry_id, registry_version_id', `1, '${REGISTRY}', '${OTHER}'`),
      /import_registry_invalid/,
    );
  });

  it('refuses a staged row that is unsafe, decided already or has an error', async () => {
    const invalid = /import_row_invalid/;
    await refused(USERS.admin, insertRow('{"name":"=HYPERLINK(1)"}'), invalid);
    await refused(USERS.admin, insertRow('{"name":"<b>x</b>"}'), invalid);
    await refused(USERS.admin, insertRow('{"owner":"x"}'), invalid);
    await refused(USERS.admin, insertRow('{"name":"א"}', 'pending', `'x'`), invalid);
    await refused(USERS.admin, insertRow('{"name":"א"}', 'promoted'), invalid);
  });

  it('refuses a decision that breaks a rule, and a change to a decided row', async () => {
    const update = (set: string) => `update public.import_rows set ${set} where id = ${row}`;
    const invalid = /import_decision_invalid/;
    const note = `reviewer_note = 'x', status = 'rejected', decision = 'hold'`;
    const bad = [
      `decision = 'delete'`,
      `decision = 'link', target_supplier_id = null`,
      `decision = 'new', target_supplier_id = '${SUPPLIER}'`,
      `decision = 'link', target_supplier_id = '${OTHER}'`,
      `decision = 'new', edited = '{"name":"@SUM(A1)"}'`,
      `decision = 'new', status = 'promoted'`,
      note,
    ];
    for (const set of bad) await refused(USERS.admin, update(set), invalid);
    await as(db, USERS.admin, async () => {
      await db.exec(update(`decision = 'link', target_supplier_id = '${SUPPLIER}'`));
    });
    assert.equal(
      await count(
        db,
        `select 1 from public.import_rows where id = ${row} and decided_by = '${USERS.admin}'
        and decided_at is not null and decision = 'link'`,
      ),
      1,
    );
    await db.exec(`update public.import_rows set status = 'rejected', reviewer_note = 'כפול',
      decision = 'hold', target_supplier_id = null where id = ${row}`);
    await refused(USERS.admin, update(`decision = 'hold'`), /already_decided/);
  });

  it('rejects a direct call of a new definer function by anyone but an admin', async () => {
    for (const user of [USERS.manager, USERS.editor, USERS.viewer, USERS.auditor]) {
      await refused(user, `select public.import_batch_candidates('${batch}')`, /authorized/i);
      await refused(user, `select public.promote_import_row(${row})`, /authorized/i);
    }
    await refused(USERS.admin, `select public.promote_import_row(${row})`, /import_row_invalid/);
  });

  it('keeps the row promotion helper out of reach of the signed-in role', async () => {
    await refused(USERS.admin, `select private.apply_excel_row(${row})`, /permission denied/);
  });
});
