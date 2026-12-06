import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Writes of the Excel import. Each runs as the caller: the admin policies pick who may write,
// and the check_excel_* triggers (20261216000000 and 20261216000100) hold the content rules.

export async function isAdmin(db: Db): Promise<boolean> {
  const result = await sql<{ admin: boolean }>`select private.is_admin() as admin`.execute(db);
  return result.rows[0]?.admin === true;
}

export async function excelBatchExists(db: Db, id: string): Promise<boolean> {
  const found = await db
    .selectFrom('import_batches')
    .select('id')
    .where('id', '=', id)
    .where('script_name', '=', 'excel_import')
    .executeTakeFirst();
  return found !== undefined;
}

/** Suggestions for the pending rows of a batch, in file order. */
export async function pendingCandidates(db: Db, batch: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select public.import_batch_candidates(${batch}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

export interface Document {
  readonly url: string | null;
  readonly file_name: string | null;
  readonly content_sha256: string | null;
  readonly storage_path: string | null;
  readonly published_on: string | null;
}

/** A repeated hash raises 23505 (the unique index), which the service answers as a duplicate. */
export async function insertDocument(db: Db, document: Document): Promise<string> {
  const row = await db
    .insertInto('source_documents')
    .values(document)
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

/** The Excel batch of a file hash, if one was staged. */
export async function batchOfDigest(db: Db, digest: string) {
  return db
    .selectFrom('source_documents as d')
    .innerJoin('import_batches as b', 'b.source_document_id', 'd.id')
    .select('b.id')
    .where('d.content_sha256', '=', digest)
    .where('b.script_name', '=', 'excel_import')
    .limit(1)
    .executeTakeFirst();
}

export function documentOfDigest(db: Db, digest: string) {
  return db
    .selectFrom('source_documents')
    .select('id')
    .where('content_sha256', '=', digest)
    .executeTakeFirst();
}

export async function insertRegistry(db: Db, name: string): Promise<string> {
  const row = await db
    .insertInto('registries')
    .values({ name, status: 'unknown' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export async function insertVersion(db: Db, registry: string): Promise<string> {
  const row = await db
    .insertInto('registry_versions')
    .values({ registry_id: registry })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export async function linkVersion(db: Db, version: string, document: string): Promise<void> {
  await db
    .updateTable('registry_versions')
    .set({ source_document_id: document })
    .where('id', '=', version)
    .execute();
}

export interface NewBatch {
  readonly document: string;
  readonly registry: string | null;
  readonly version: string | null;
  readonly rows: number;
}

export async function insertBatch(db: Db, batch: NewBatch): Promise<string> {
  const row = await db
    .insertInto('import_batches')
    .values({
      source_document_id: batch.document,
      registry_id: batch.registry,
      registry_version_id: batch.version,
      script_name: 'excel_import',
      row_count: batch.rows,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

/** The rows as JSON text first: postgres.js would send a string typed as jsonb as a JSON string. */
export async function insertRows(db: Db, batch: string, rows: readonly unknown[]): Promise<void> {
  await sql`
    insert into public.import_rows (batch_id, row_number, raw, edited, decision)
    select ${batch}::uuid, (x.item ->> 'row_number')::integer, x.item -> 'raw',
      x.item -> 'edited', 'hold'
    from jsonb_array_elements(${JSON.stringify(rows)}::text::jsonb)
      with ordinality as x(item, position)
    order by x.position`.execute(db);
}

export interface Decision {
  readonly row: number;
  readonly decision: string;
  readonly target: string | null;
  readonly edited: unknown;
  readonly note: string | null;
}

/** True when a row of an Excel batch took the decision (the trigger refuses a decided one). */
export async function decideRow(db: Db, d: Decision): Promise<boolean> {
  const skip = d.decision === 'skip';
  // A missing value is SQL null; an explicit JSON null stays a value and is refused.
  const edited = d.edited === undefined ? null : JSON.stringify(d.edited);
  const result = await sql`
    update public.import_rows r set
      decision = ${skip ? 'hold' : d.decision},
      target_supplier_id = ${d.target}::uuid,
      edited = ${edited}::text::jsonb,
      status = ${skip ? 'rejected' : 'pending'},
      reviewer_note = ${skip ? d.note : null}
    from public.import_batches b
    where r.id = ${d.row}::bigint and r.batch_id = b.id and b.script_name = 'excel_import'
    returning r.id`.execute(db);
  return result.rows.length > 0;
}

/** Locks the batch so two applies do not run together. */
export async function lockExcelBatch(db: Db, id: string): Promise<boolean> {
  const found = await db
    .selectFrom('import_batches')
    .select('id')
    .where('id', '=', id)
    .where('script_name', '=', 'excel_import')
    .forUpdate()
    .executeTakeFirst();
  return found !== undefined;
}

export async function decidedRowIds(db: Db, batch: string): Promise<number[]> {
  const rows = await db
    .selectFrom('import_rows')
    .select('id')
    .where('batch_id', '=', batch)
    .where('status', '=', 'pending')
    .where('decision', 'in', ['new', 'link'])
    .orderBy('row_number')
    .execute();
  return rows.map((row) => row.id);
}

/** True when the row was promoted; false when it failed and kept its reason in error. */
export async function promoteRow(db: Db, row: number): Promise<boolean> {
  const result = await sql<{ ok: boolean }>`
    select public.promote_import_row(${row}::bigint) as ok`.execute(db);
  return result.rows[0]?.ok === true;
}

export async function countPending(db: Db, batch: string): Promise<number> {
  const found = await db
    .selectFrom('import_rows')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('batch_id', '=', batch)
    .where('status', '=', 'pending')
    .executeTakeFirstOrThrow();
  return Number(found.n);
}

export async function setBatchStatus(db: Db, batch: string, status: string): Promise<void> {
  await db.updateTable('import_batches').set({ status }).where('id', '=', batch).execute();
}
