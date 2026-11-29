import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Dates are read as text: drivers turn a date column into a Date object, and the rules
// compare YYYY-MM-DD strings.
// Approaches and staff answers, as the caller. The insert and update policies limit writes
// to the request's unit; approach_answers is the only way to read answers, and it hides a
// sealed offer (migration 20261129200000).

/** Today in Israel by the database clock, the same one that decides what is sealed. */
export async function israelToday(db: Db): Promise<string> {
  const result = await sql<{ today: string }>`select private.israel_today()::text as today`.execute(
    db,
  );
  return result.rows[0]?.today ?? '';
}

/** Editors and unit managers of the request's unit, and admins. */
export async function mayEditRequest(db: Db, request: string): Promise<boolean> {
  const result = await sql<{ ok: boolean }>`select private.in_unit(private.request_unit(${request}),
    array['editor', 'unit_manager']) as ok`.execute(db);
  return result.rows[0]?.ok === true;
}

/** The request's status, or undefined when it is not there or RLS hides it. */
export async function requestStatus(db: Db, request: string): Promise<string | undefined> {
  const row = await db
    .selectFrom('engagement_requests')
    .select('status')
    .where('id', '=', request)
    .executeTakeFirst();
  return row?.status;
}

export async function insertApproaches(
  db: Db,
  rows: readonly {
    request_id: string;
    supplier_id: string;
    approached_on: string;
    channel: string;
    respond_by: string | null;
  }[],
): Promise<number> {
  const result = await db
    .insertInto('supplier_approaches')
    .values([...rows])
    .onConflict((conflict) => conflict.columns(['request_id', 'supplier_id']).doNothing())
    .executeTakeFirst();
  return Number(result.numInsertedOrUpdatedRows ?? 0n);
}

export function approachesOf(db: Db, request: string) {
  return db
    .selectFrom('supplier_approaches')
    .select(['id', sql<string | null>`respond_by::text`.as('respond_by')])
    .where('request_id', '=', request)
    .execute();
}

export async function moveDeadlines(
  db: Db,
  ids: readonly string[],
  change: { respond_by: string; deadline_note: string },
): Promise<number> {
  const result = await db
    .updateTable('supplier_approaches')
    .set(change)
    .where('id', 'in', [...ids])
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

export function approachById(db: Db, approach: string) {
  return db
    .selectFrom('supplier_approaches')
    .select([
      'id',
      'request_id',
      sql<string>`approached_on::text`.as('approached_on'),
      sql<string | null>`respond_by::text`.as('respond_by'),
    ])
    .where('id', '=', approach)
    .executeTakeFirst();
}

export async function hasCurrentAnswer(db: Db, approach: string): Promise<boolean> {
  const row = await db
    .selectFrom('approach_answers')
    .select('id')
    .where('approach_id', '=', approach)
    .executeTakeFirst();
  return row !== undefined;
}

export async function insertStaffAnswer(
  db: Db,
  row: {
    id: string;
    approach_id: string;
    answer: string;
    offer_amount: number | null;
    offer_includes_vat: boolean | null;
    decline_reason: string | null;
    note: string | null;
    received_on: string;
  },
): Promise<void> {
  await db
    .insertInto('approach_responses')
    .values({ ...row, source: 'staff' })
    .execute();
}
