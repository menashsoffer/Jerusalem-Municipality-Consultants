import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The private read functions keep the role check inside (memberships and suppliers have no
// member read policies). The write is a plain update as the caller: the policy and trigger of
// 20261215000000 decide who may and which date is accepted.

export async function registryReviews(db: Db): Promise<unknown> {
  const result = await sql<{ v: unknown }>`select private.registry_reviews() as v`.execute(db);
  return result.rows[0]?.v;
}

export async function registryReview(db: Db, version: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.registry_review(${version}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

/** How many rows changed: 0 when the version is unknown or the caller may not review it. */
export async function updateValidity(db: Db, version: string, validUntil: string | null) {
  const result = await sql`
    update public.registry_versions set valid_until = ${validUntil}::date
    where id = ${version}::uuid`.execute(db);
  return Number(result.numAffectedRows);
}

/** Whether the caller reviews the registry of this membership (false when it is unknown). */
export async function reviewsMembership(db: Db, membership: string): Promise<boolean> {
  const result = await sql<{ v: boolean }>`
    select private.reviews_registry((select v.registry_id from public.memberships m
      join public.registry_versions v on v.id = m.registry_version_id
      where m.id = ${membership}::uuid)) as v`.execute(db);
  return result.rows[0]?.v === true;
}

/** Verifies or rejects a membership; a removed one stays as it is. */
export async function updateMembership(
  db: Db,
  membership: string,
  change: { readonly status: string; readonly note: string | null },
): Promise<void> {
  await sql`
    update public.memberships m
    set review_status = ${change.status}, note = coalesce(${change.note}, m.note)
    where m.id = ${membership}::uuid and m.review_status <> 'removed'`.execute(db);
}
