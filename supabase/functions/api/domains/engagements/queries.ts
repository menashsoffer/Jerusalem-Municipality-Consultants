import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Engagement request writes. Each runs as the caller: the insert and update policies on
// engagement_requests decide which unit's request they may touch, and the check_rules
// trigger applies the content rules.

export interface RequestRow {
  readonly unit_id: string;
  readonly subject: string;
  readonly estimated_value: number;
  readonly value_includes_vat: boolean;
  readonly requested_exemption: string | null;
}

export type RequestDetails = Omit<RequestRow, 'unit_id'>;

export async function insertRequest(db: Db, row: RequestRow): Promise<string> {
  const created = await db
    .insertInto('engagement_requests')
    .values(row)
    .returning('id')
    .executeTakeFirstOrThrow();
  return created.id;
}

/** The status, or undefined when the request does not exist or RLS hides it. */
export async function statusOf(db: Db, request: string): Promise<string | undefined> {
  const row = await db
    .selectFrom('engagement_requests')
    .select('status')
    .where('id', '=', request)
    .executeTakeFirst();
  return row?.status;
}

/** How many rows changed: 0 when the update policy does not let the caller write it. */
export async function updateDetails(db: Db, request: string, details: RequestDetails) {
  const result = await db
    .updateTable('engagement_requests')
    .set(details)
    .where('id', '=', request)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

export async function markCancelled(db: Db, request: string, note: string) {
  const result = await db
    .updateTable('engagement_requests')
    .set({ status: 'cancelled', cancel_note: note })
    .where('id', '=', request)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

/** The first content rule the value breaks, from the same SQL the triggers use. */
export async function ruleProblem(db: Db, rule: string, value: string) {
  const result = await sql<{ problem: string | null }>`
    select private.rule_problem(${rule}, ${value}) as problem`.execute(db);
  return result.rows[0]?.problem ?? null;
}
