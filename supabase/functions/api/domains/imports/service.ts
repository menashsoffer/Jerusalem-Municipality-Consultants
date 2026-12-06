import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import {
  batchOfDigest,
  countPending,
  decidedRowIds,
  decideRow,
  documentOfDigest,
  excelBatchExists,
  insertBatch,
  insertDocument,
  insertRegistry,
  insertRows,
  insertVersion,
  isAdmin,
  linkVersion,
  lockExcelBatch,
  pendingCandidates,
  promoteRow,
  setBatchStatus,
  type Decision,
} from './queries.ts';
import type { Staged } from './schemas.ts';

// The Excel import (moved from stage_excel_import, decide_import_rows and apply_import_batch).
// Admin only, as the caller. The content rules are checked by the triggers of 20261214000000
// and 20261214000100; what is checked here is only what must be known before a write, and the
// answers carry the same reason:<key> as the functions did.

export interface Context {
  readonly db: Db;
}

type Item = Record<string, unknown>;
const MAX_ROWS = 5000;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const ROW_NUMBER = /^[1-9][0-9]{0,7}$/u;
const ROW_ID = /^[0-9]{1,15}$/u;
const DECISIONS = new Set(['new', 'link', 'hold', 'skip']);

function refusal(key: string, status = 400, code = '22023'): ApiError {
  return new ApiError({ status, code, message: `reason:${key}` });
}

async function adminOnly(db: Db): Promise<void> {
  if (!(await isAdmin(db))) throw forbidden();
}

/** A string, or null for anything else (the SQL `->>` of a missing key). */
function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** A non-empty string, or null (the SQL `nullif(x ->> 'k', '')`). */
function blank(value: unknown): string | null {
  const found = text(value);
  return found === '' ? null : found;
}

function isItem(value: unknown): value is Item {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// ---- stage

export async function stageExcel({ db }: Context, batch: Item): Promise<Staged> {
  await adminOnly(db);
  if ('batch_id' in batch) return reopen(db, text(batch.batch_id));
  const rows = batchRows(batch);
  const found = await newDocument(db, batch);
  if ('duplicate' in found) return found.duplicate;
  const registry = await registryOf(db, batch);
  if (registry.created) await linkVersion(db, registry.version ?? '', found.document);
  const id = await insertBatch(db, {
    document: found.document,
    registry: registry.registry,
    version: registry.version,
    rows: rows.length,
  });
  if (!rows.every((r) => isItem(r) && ROW_NUMBER.test(String(r.row_number)))) {
    throw refusal('import_row_invalid');
  }
  await insertRows(db, id, rows);
  return { batch_id: id, duplicate: false, rows: await staged(db, id) };
}

/** The rows of a new batch; a file without hash or path, or a bad row count, is refused. */
function batchRows(batch: Item): readonly unknown[] {
  const rows = batch.rows;
  const noFile = text(batch.content_sha256) === null || text(batch.storage_path) === null;
  if (noFile || !Array.isArray(rows) || rows.length < 1 || rows.length > MAX_ROWS) {
    throw refusal('import_batch_invalid');
  }
  return rows;
}

async function staged(db: Db, batch: string): Promise<NonNullable<Staged['rows']>> {
  return (await pendingCandidates(db, batch)) as NonNullable<Staged['rows']>;
}

async function reopen(db: Db, id: string | null): Promise<Staged> {
  if (id === null || !GUID.test(id)) throw refusal('import_batch_invalid');
  if (!(await excelBatchExists(db, id))) throw refusal('import_batch_missing', 404, 'P0002');
  return { batch_id: id, duplicate: true, rows: await staged(db, id) };
}

/** The new file's document, or the answer for a file that was imported already. */
async function newDocument(
  db: Db,
  batch: Item,
): Promise<{ document: string } | { duplicate: Staged }> {
  await sql`savepoint stage_document`.execute(db);
  try {
    const document = await insertDocument(db, {
      url: blank(batch.url),
      file_name: text(batch.file_name),
      content_sha256: text(batch.content_sha256),
      storage_path: text(batch.storage_path),
      published_on: blank(batch.published_on),
    });
    return { document };
  } catch (error) {
    if ((error as { code?: string }).code !== '23505') throw error;
    await sql`rollback to savepoint stage_document`.execute(db);
    return { duplicate: await duplicateOf(db, text(batch.content_sha256) ?? '') };
  }
}

async function duplicateOf(db: Db, digest: string): Promise<Staged> {
  const existing = await batchOfDigest(db, digest);
  if (existing) return { batch_id: existing.id, duplicate: true };
  const document = await documentOfDigest(db, digest);
  return { batch_id: null, source_document_id: document?.id, duplicate: true };
}

interface RegistryChoice {
  readonly registry: string | null;
  readonly version: string | null;
  readonly created: boolean;
}

/** The registry and version to batch under; a name makes a registry, a registry a version. */
async function registryOf(db: Db, batch: Item): Promise<RegistryChoice> {
  let registry = blank(batch.registry_id);
  let version = blank(batch.registry_version_id);
  if ([registry, version].some((id) => id !== null && !GUID.test(id))) {
    throw refusal('import_registry_invalid');
  }
  const name = text(batch.registry_name)?.trim();
  if (registry === null && name) registry = await insertRegistry(db, name);
  const created = registry !== null && version === null;
  if (created) version = await newVersion(db, registry ?? '');
  return { registry, version, created };
}

/** A registry id that matches no registry fails its foreign key (23503) before the trigger. */
async function newVersion(db: Db, registry: string): Promise<string> {
  try {
    return await insertVersion(db, registry);
  } catch (error) {
    if ((error as { code?: string }).code !== '23503') throw error;
    throw refusal('import_registry_invalid');
  }
}

// ---- decide

function parseDecision(item: unknown): Decision {
  if (!isItem(item)) throw refusal('import_decision_invalid');
  const decision = text(item.decision);
  const target = blank(item.target_supplier_id);
  const row = String(item.row_id);
  if (decision === null || !DECISIONS.has(decision) || !ROW_ID.test(row)) {
    throw refusal('import_decision_invalid');
  }
  if (target !== null && !GUID.test(target)) throw refusal('import_decision_invalid');
  return { row: Number(row), decision, target, edited: item.edited, note: text(item.note) };
}

/** The number of rows decided. One bad decision, or a row decided already, changes none. */
export async function decideRows({ db }: Context, decisions: readonly unknown[]): Promise<number> {
  await adminOnly(db);
  if (decisions.length > MAX_ROWS) throw refusal('import_decision_invalid');
  let changed = 0;
  for (const item of decisions) {
    if (!(await decideRow(db, parseDecision(item)))) throw refusal('already_decided');
    changed += 1;
  }
  return changed;
}

// ---- apply

export interface Applied {
  readonly promoted: number;
  readonly failed: number;
  readonly pending: number;
}

/** Promotes the decided rows, each in its own subtransaction, then closes or keeps the batch. */
export async function applyBatch({ db }: Context, batch: string): Promise<Applied> {
  await adminOnly(db);
  if (!(await lockExcelBatch(db, batch))) throw refusal('import_batch_missing', 404, 'P0002');
  let promoted = 0;
  let failed = 0;
  for (const id of await decidedRowIds(db, batch)) {
    if (await promoteRow(db, id)) promoted += 1;
    else failed += 1;
  }
  const pending = await countPending(db, batch);
  await setBatchStatus(db, batch, pending === 0 ? 'done' : 'in_review');
  return { promoted, failed, pending };
}
