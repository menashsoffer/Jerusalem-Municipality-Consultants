import { randomUUID } from 'node:crypto';

import type { Db } from '../../server/db.ts';
import { ApiError } from '../../server/errors.ts';
import {
  cancelOwnChange,
  insertChange,
  insertDocument,
  supplierChanges,
  supplierDocuments,
  supplierFile,
} from './supplier-queries.ts';
import type { Propose, SaveDocument } from './supplier-schemas.ts';

// The supplier area functions (moved from portal_supplier, portal_changes,
// portal_propose_change, portal_documents and portal_save_document). The rules live in SQL
// and keep their answers; here only the shape of a malformed id or date is mapped.

export interface Context {
  readonly db: Db;
}

const UUID = /^[0-9a-f-]{36}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
// invalid_datetime_format and datetime_field_overflow: a day such as 2026-02-30.
const BAD_DATE = new Set(['22007', '22008']);

const unavailable = () =>
  new ApiError({ status: 404, code: 'P0002', message: 'reason:supplier_unavailable' });
const badDate = () => new ApiError({ status: 400, code: '22023', message: 'reason:date_invalid' });

const blankToNull = (value: string | null | undefined): string | null =>
  value === undefined || value === null || value === '' ? null : value;

function known(supplier: string): string {
  if (!UUID.test(supplier)) throw unavailable();
  return supplier;
}

export const supplierOf = ({ db }: Context, supplier: string) => supplierFile(db, known(supplier));
export const changesOf = ({ db }: Context, supplier: string) =>
  supplierChanges(db, known(supplier));
export const documentsOf = ({ db }: Context, supplier: string) =>
  supplierDocuments(db, known(supplier));

/** Proposes a change: an insert as the caller; the trigger checks and stamps it. */
export async function proposeChange({ db }: Context, request: Propose) {
  const id = randomUUID();
  await insertChange(db, {
    id,
    supplier: request.supplier_id,
    kind: request.kind,
    contactKind: blankToNull(request.contact_kind),
    contactId: blankToNull(request.contact_id),
    value: request.value,
    reason: request.reason ?? null,
  });
  return { request_id: id, status: 'pending' };
}

const decided = () =>
  new ApiError({ status: 404, code: 'P0002', message: 'reason:already_decided' });

/** Cancels the caller's own waiting proposal (moved from cancel_supplier_change). */
export async function cancelChange({ db }: Context, request: string): Promise<void> {
  if (!(await cancelOwnChange(db, request))) throw decided();
}

/** Saves an uploaded file: an insert as the caller; the trigger checks and replaces. */
export async function saveDocument({ db }: Context, request: SaveDocument) {
  const supplier = known(request.supplier_id);
  if (typeof request.valid_until !== 'string' || !DAY.test(request.valid_until)) {
    throw badDate();
  }
  try {
    return await insertDocument(db, {
      supplier,
      kind: request.kind,
      path: request.storage_path ?? null,
      until: request.valid_until,
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && BAD_DATE.has(String(error.code))) {
      throw badDate();
    }
    throw error;
  }
}
