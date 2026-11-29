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

/** Who sees a request's approaches: editors and managers of its unit, admins, auditors. */
export async function mayReadApproaches(db: Db, request: string): Promise<boolean> {
  const result = await sql<{ ok: boolean }>`select private.in_unit(private.request_unit(${request}),
    array['editor', 'unit_manager']) or private.can_read_all() as ok`.execute(db);
  return result.rows[0]?.ok === true;
}

/** Members and auditors; the same people who see the catalog. */
export async function isMember(db: Db): Promise<boolean> {
  const result = await sql<{ ok: boolean }>`select private.is_member()
    or private.has_role(array['auditor']) as ok`.execute(db);
  return result.rows[0]?.ok === true;
}

/** A request's approaches with each one's current answer, sealed parts already empty. */
export function approachList(db: Db, request: string) {
  return db
    .selectFrom('supplier_approaches as a')
    .innerJoin('suppliers as s', 's.id', 'a.supplier_id')
    .leftJoin('approach_answers as x', 'x.approach_id', 'a.id')
    .select([
      'a.id',
      'a.supplier_id',
      's.display_name',
      'a.channel',
      sql<string>`a.approached_on::text`.as('approached_on'),
      sql<string | null>`a.respond_by::text`.as('respond_by'),
      'x.id as answer_id',
      'x.answer',
      sql<number | null>`x.offer_amount::float8`.as('offer_amount'),
      'x.offer_includes_vat',
      'x.decline_reason',
      'x.note',
      'x.file_path',
      'x.source',
      sql<string | null>`x.received_on::text`.as('received_on'),
      sql<string | null>`x.created_at::text`.as('created_at'),
      'x.sealed',
    ])
    .where('a.request_id', '=', request)
    .orderBy('s.display_name')
    .orderBy('a.id')
    .execute();
}

export function lastApproaches(db: Db, suppliers: readonly string[]) {
  return db
    .selectFrom('supplier_last_approaches')
    .select(['supplier_id', sql<string>`last_on::text`.as('last_on')])
    .where('supplier_id', 'in', [...suppliers])
    .execute();
}

/** The approach with its current answer, when it belongs to the request. */
export function awardCandidate(db: Db, request: string, approach: string) {
  return db
    .selectFrom('supplier_approaches as a')
    .leftJoin('approach_answers as x', 'x.approach_id', 'a.id')
    .select([
      'a.id',
      'a.supplier_id',
      sql<string | null>`a.respond_by::text`.as('respond_by'),
      'x.answer',
    ])
    .where('a.id', '=', approach)
    .where('a.request_id', '=', request)
    .executeTakeFirst();
}

export async function markAwarded(
  db: Db,
  request: string,
  award: { supplier_id: string; awarded_approach_id: string; award_note: string | null },
): Promise<number> {
  const result = await db
    .updateTable('engagement_requests')
    .set({ status: 'awarded', ...award })
    .where('id', '=', request)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}
