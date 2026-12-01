import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Supplier writes. Each runs as the caller: the update policies decide which rows they may
// touch, and the check_status_change and check_rules triggers apply the rules.

export interface StatusColumns {
  readonly status: 'active' | 'inactive';
  readonly status_reason: string | null;
  readonly status_source: string | null;
  readonly status_changed_on: string | null;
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

/** 0 when the change is decided already, or is not the caller's own staff change. */
export async function markChangeCancelled(db: Db, request: string) {
  const result = await db
    .updateTable('supplier_change_requests')
    .set({ status: 'cancelled' })
    .where('id', '=', request)
    .where('status', '=', 'pending')
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}
