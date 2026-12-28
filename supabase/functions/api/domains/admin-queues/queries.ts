import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Writes of the three management queues. Each runs as the caller: the decide policies pick the
// rows they may update, and the check_decision triggers apply the rules and stamp who decided.

export async function isAdmin(db: Db): Promise<boolean> {
  const result = await sql<{ admin: boolean }>`select private.is_admin() as admin`.execute(db);
  return result.rows[0]?.admin === true;
}

/** Locks the row, so two decisions on it do not both pass. Undefined when none is pending. */
export function pendingCandidate(db: Db, id: string) {
  return db
    .selectFrom('identifier_candidates')
    .selectAll()
    .where('id', '=', id)
    .where('status', '=', 'pending')
    .forUpdate()
    .executeTakeFirst();
}

export function pendingProposal(db: Db, id: string) {
  return db
    .selectFrom('threshold_proposals')
    .selectAll()
    .where('id', '=', id)
    .where('status', '=', 'pending')
    .forUpdate()
    .executeTakeFirst();
}

export function pendingRequest(db: Db, id: string) {
  return db
    .selectFrom('category_requests')
    .selectAll()
    .where('id', '=', id)
    .where('status', '=', 'pending')
    .forUpdate()
    .executeTakeFirst();
}

export type Candidate = NonNullable<Awaited<ReturnType<typeof pendingCandidate>>>;
export type Proposal = NonNullable<Awaited<ReturnType<typeof pendingProposal>>>;
export type Request = NonNullable<Awaited<ReturnType<typeof pendingRequest>>>;

/**
 * A duplicate number raises 23505, which the answer maps to 409. The row is copied inside SQL:
 * a JavaScript Date keeps milliseconds only, and check_registry needs checked_at to equal the
 * candidate's found_at to the microsecond.
 */
export async function insertIdentifier(db: Db, c: Candidate): Promise<string> {
  const row = await db
    .insertInto('supplier_identifiers')
    .columns([
      'supplier_id',
      'scheme',
      'value',
      'source',
      'registrar_name',
      'registrar_status',
      'checked_at',
    ])
    .expression(
      db
        .selectFrom('identifier_candidates')
        .select([
          'supplier_id',
          'scheme',
          'value',
          'source',
          'registrar_name',
          'registrar_status',
          'found_at',
        ])
        .where('id', '=', c.id),
    )
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

/**
 * While there is one active admin, accepting a number is also its verification (#527). With a
 * second admin this changes nothing, and the number waits for another person.
 */
export async function verifyIfSoleAdmin(db: Db, identifier: string): Promise<void> {
  await db
    .updateTable('supplier_identifiers')
    .set({ review_status: 'verified' })
    .where('id', '=', identifier)
    .where(sql<boolean>`(select private.sole_admin())`)
    .execute();
}

/** The row of an approved proposal: unofficial, ending on the last day of its month. */
export async function insertThreshold(db: Db, p: Proposal): Promise<string> {
  const row = await db
    .insertInto('thresholds')
    .values({
      valid_from: p.valid_from,
      valid_until: sql<string>`(${p.valid_from}::date + interval '1 month' - interval '1 day')::date`,
      no_tender_max: p.no_tender_max,
      zuta4_max: p.zuta4_max,
      zuta6_max: p.zuta6_max,
      index_value: p.index_value,
      source: p.source,
      is_official: false,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export async function insertCategory(db: Db, r: Request): Promise<string> {
  const row = await db
    .insertInto('categories')
    .values({ name: r.proposed_name, description: r.description, parent_id: r.parent_id })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

/** The decision_note rule of the SQL function: raises invalid:<key> for a note that fails it. */
export async function checkNote(db: Db, note: string | null): Promise<void> {
  await sql`select private.raise_rule(private.rule_problem('decision_note', ${note}::text))`.execute(
    db,
  );
}

export async function decideCandidate(
  db: Db,
  id: string,
  decision: { readonly status: 'accepted' | 'dismissed'; readonly identifier: string | null },
) {
  await db
    .updateTable('identifier_candidates')
    .set({ status: decision.status, identifier_id: decision.identifier })
    .where('id', '=', id)
    .execute();
}

export async function decideProposal(
  db: Db,
  id: string,
  decision: {
    readonly status: 'approved' | 'rejected';
    readonly threshold: string | null;
    readonly note: string | null;
  },
) {
  await db
    .updateTable('threshold_proposals')
    .set({
      status: decision.status,
      threshold_id: decision.threshold,
      decision_note: decision.note,
    })
    .where('id', '=', id)
    .execute();
}

export async function decideRequest(
  db: Db,
  id: string,
  decision: {
    readonly status: 'approved' | 'rejected' | 'linked';
    readonly category: string | null;
    readonly note: string | null;
  },
) {
  await db
    .updateTable('category_requests')
    .set({
      status: decision.status,
      resolved_category_id: decision.category,
      decision_note: decision.note,
    })
    .where('id', '=', id)
    .execute();
}
