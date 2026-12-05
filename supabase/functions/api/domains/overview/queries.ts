import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The home screen's counts, read as the caller, so RLS decides which rows each count sees.
// Counts over rows the caller may not read go through private helpers that check the role
// themselves (migration 20261209000000).

export interface Roles {
  readonly admin: boolean;
  readonly member: boolean;
  readonly manager: boolean;
}

export async function rolesOf(db: Db): Promise<Roles> {
  const result = await sql<Roles>`select private.is_admin() as admin,
    private.is_member() as member,
    private.has_role(array['unit_manager']) as manager`.execute(db);
  return result.rows[0] ?? { admin: false, member: false, manager: false };
}

async function one(db: Db, query: ReturnType<typeof sql<{ n: number }>>): Promise<number> {
  const result = await query.execute(db);
  return result.rows[0]?.n ?? 0;
}

/** The counts every member sees on the home screen. */
export async function homeCounts(db: Db) {
  const result = await sql<{
    active_suppliers: number;
    registries: number;
    memberships: number;
    memberships_verified: number;
    suppliers_identified: number;
  }>`select
    (select count(*) from public.suppliers where status = 'active')::int as active_suppliers,
    (select count(*) from public.registries where status = 'active')::int as registries,
    m.memberships, m.memberships_verified,
    private.identified_suppliers() as suppliers_identified
    from private.membership_counts() m`.execute(db);
  const row = result.rows[0];
  if (!row) throw new Error('no counts');
  return row;
}

/** Open requests in the caller's units (all of them for an admin); RLS limits the rows. */
export function openRequests(db: Db): Promise<number> {
  return one(
    db,
    sql<{ n: number }>`select count(*)::int as n from public.engagement_requests
      where status in ('draft', 'submitted', 'approved')`,
  );
}

/** Requests whose offers are all open and wait for a winner, in the caller's units. */
export function requestsToAward(db: Db): Promise<number> {
  return one(db, sql<{ n: number }>`select private.awaiting_award() as n`);
}

export async function lapsed(db: Db, today: string) {
  const result = await sql<{
    registry_id: string;
    name: string;
    count: number;
    ended_on: string;
  }>`select registry_id, name, count, ended_on
    from private.lapsed_pools(${today}::date)`.execute(db);
  return result.rows;
}

/** The three words searched most in the last 30 days, each at least 3 times. */
export async function popularSearches(db: Db) {
  const result = await sql<{ term: string; count: number }>`select term, count
    from private.popular_search_terms()`.execute(db);
  return result.rows;
}

export async function adminHomeCounts(db: Db) {
  const result = await sql<{ kind_suggestions_pending: number; registries_without_unit: number }>`
    select
      (select count(*) from public.kind_suggestions where status = 'pending')::int
        as kind_suggestions_pending,
      (select count(*) from public.registries where status = 'active'
        and owner_unit_id is null)::int as registries_without_unit`.execute(db);
  const row = result.rows[0];
  if (!row) throw new Error('no counts');
  return row;
}

/** Waiting sign-ups and access changes the caller may decide; RLS picks the rows. */
export function usersPending(db: Db): Promise<number> {
  return one(
    db,
    sql<{ n: number }>`select ((select count(*) from public.profiles where status = 'pending')
      + (select count(*) from public.access_change_requests r
        where r.status = 'pending' and private.may_decide_change(r)))::int as n`,
  );
}

export async function adminQueueCounts(db: Db) {
  const result = await sql<{
    identifiers_pending: number;
    categories_pending: number;
    thresholds_pending: number;
    addresses_not_found: number;
    supplier_links_pending: number;
  }>`select
    (select count(*) from public.identifier_candidates where status = 'pending')::int
      as identifiers_pending,
    (select count(*) from public.category_requests where status = 'pending')::int
      as categories_pending,
    (select count(*) from public.threshold_proposals where status = 'pending')::int
      as thresholds_pending,
    (select count(*) from public.address_checks where result = 'not_found')::int
      as addresses_not_found,
    ((select count(*) from public.supplier_accounts a where a.status = 'pending'
      or (a.status = 'active' and a.method = 'email_match'
        and a.created_at > now() - interval '7 days'))
      + (select count(*) from public.supplier_documents d where d.status = 'pending'))::int
      as supplier_links_pending`.execute(db);
  const row = result.rows[0];
  if (!row) throw new Error('no counts');
  return row;
}

/** Counts one cleaned search word for today; the helper checks the caller is a member. */
export async function countSearch(db: Db, term: string): Promise<void> {
  await sql`select private.count_search(${term})`.execute(db);
}
