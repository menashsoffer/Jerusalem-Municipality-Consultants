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
