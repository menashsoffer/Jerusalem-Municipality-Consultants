import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The supplier area, all as the caller. The reads are self-checking helpers; the writes are
// plain inserts that the triggers on the tables decide. A supplier cannot read those tables,
// so an insert returns nothing.

export async function supplierFile(db: Db, supplier: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_supplier_read(${supplier}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

export async function supplierChanges(db: Db, supplier: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_changes_read(${supplier}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

export async function supplierDocuments(db: Db, supplier: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_documents_read(${supplier}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

export interface NewChange {
  readonly id: string;
  readonly supplier: string;
  readonly kind: string;
  readonly contactKind: string | null;
  readonly contactId: string | null;
  readonly value: string;
  readonly reason: string | null;
}

export async function insertChange(db: Db, change: NewChange): Promise<void> {
  await sql`
    insert into public.supplier_change_requests
      (id, supplier_id, change_kind, contact_kind, contact_id, new_value, reason, origin)
    values (${change.id}::uuid, ${change.supplier}::uuid, ${change.kind}, ${change.contactKind},
      ${change.contactId}::uuid, ${change.value}, ${change.reason}, 'supplier')`.execute(db);
}

export interface NewDocument {
  readonly supplier: string;
  readonly kind: string;
  readonly path: string | null;
  readonly until: string;
}

/** Inserts the upload and reads it back by its path (the trigger trims the path). */
export async function insertDocument(db: Db, document: NewDocument): Promise<unknown> {
  await sql`
    insert into public.supplier_documents (supplier_id, kind, storage_path, valid_until)
    values (${document.supplier}::uuid, ${document.kind}, ${document.path},
      ${document.until}::date)`.execute(db);
  const result = await sql<{ v: unknown }>`
    select private.portal_document_saved(trim(${document.path})) as v`.execute(db);
  return result.rows[0]?.v;
}

/** Cancels the caller's own waiting proposal; false when there is none. */
export async function cancelOwnChange(db: Db, request: string): Promise<boolean> {
  const result = await sql<{ v: boolean }>`
    select private.portal_cancel_change(${request}::uuid) as v`.execute(db);
  return result.rows[0]?.v === true;
}
