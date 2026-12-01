import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';
import type { ChangeDecision } from './schemas.ts';

// Supplier writes. Each runs as the caller: the update policies decide which rows they may
// touch, and the check_status_change and check_rules triggers apply the rules.

export interface StatusColumns {
  readonly status: 'active' | 'inactive';
  readonly status_reason: string | null;
  readonly status_source: string | null;
  readonly status_changed_on: string | null;
}

export interface ChangeRow {
  readonly supplier_id: string;
  readonly change_kind: string;
  readonly contact_kind: string | null;
  readonly contact_id: string | null;
  readonly new_value: string;
  readonly reason: string | null;
}

export async function isAdmin(db: Db): Promise<boolean> {
  const result = await sql<{ admin: boolean }>`select private.is_admin() as admin`.execute(db);
  return result.rows[0]?.admin === true;
}

/** How many rows changed: 0 when the supplier is missing, merged or hidden from the caller. */
export async function updateStatus(db: Db, supplier: string, columns: StatusColumns) {
  const result = await db
    .updateTable('suppliers')
    .set(columns)
    .where('id', '=', supplier)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

/**
 * 0 when the change is decided already, or is not the caller's own staff change. The filter
 * keeps that answer now that a decider may update a waiting change too.
 */
export async function markChangeCancelled(db: Db, request: string) {
  const result = await db
    .updateTable('supplier_change_requests')
    .set({ status: 'cancelled' })
    .where('id', '=', request)
    .where('status', '=', 'pending')
    .where('origin', '=', 'staff')
    .where('created_by', '=', sql<string>`auth.uid()`)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

/** Admin, editor or unit manager: who may decide some change. */
export async function mayDecideChanges(db: Db): Promise<boolean> {
  const result = await sql<{ may: boolean }>`select private.is_admin()
    or private.has_role(array['editor', 'unit_manager']) as may`.execute(db);
  return result.rows[0]?.may === true;
}

/**
 * The SQL checks of a change, saving nothing; the caller's role is checked there too. The JSON
 * goes as text first: postgres.js would send a string typed as jsonb as a JSON string, not the
 * object (PGlite does not, so only the e2e journey caught it).
 */
export async function changeChecks(db: Db, change: unknown): Promise<unknown> {
  const result = await sql<{ result: unknown }>`select private.staff_change_checks(
    ${JSON.stringify(change)}::text::jsonb) as result`.execute(db);
  return result.rows[0]?.result;
}

/**
 * Inserts the change as the caller. The stage_change trigger fills in the checks, outcome,
 * status and author, refuses a red change and applies a green or admin one.
 */
export async function insertChange(db: Db, row: ChangeRow) {
  const result = await sql<{
    request_id: string;
    status: string;
    outcome: string;
    checks: unknown;
  }>`
    insert into public.supplier_change_requests
      (supplier_id, change_kind, contact_kind, contact_id, new_value, reason)
    values (${row.supplier_id}, ${row.change_kind}, ${row.contact_kind}, ${row.contact_id},
      ${row.new_value}, ${row.reason})
    returning id as request_id, status, outcome, checks`.execute(db);
  return result.rows[0];
}

/** 0 when the change is decided already or hidden; the trigger checks the rest. */
export async function markChangeDecided(db: Db, decision: ChangeDecision) {
  const result = await db
    .updateTable('supplier_change_requests')
    .set({ status: decision.approve ? 'approved' : 'rejected', decision_note: decision.note })
    .where('id', '=', decision.request)
    .where('status', '=', 'pending')
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}
