import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Access writes. Each runs as the caller: the policies decide which rows they may touch and
// the stage_* triggers apply the rules, so a refused write changes no row.

/** The unit of the profile decided, or undefined when it is missing, not waiting or not theirs. */
export async function decideProfileRow(
  db: Db,
  user: string,
  change: { readonly status: string; readonly note: string | null },
): Promise<string | undefined> {
  const result = await sql<{ unit_id: string }>`
    update public.profiles set status = ${change.status}, review_note = ${change.note}
    where user_id = ${user}::uuid and status = 'pending' returning unit_id`.execute(db);
  return result.rows[0]?.unit_id;
}

export interface NewGrant {
  readonly user: string;
  readonly role: string;
  readonly unit: string | null;
}

export async function insertGrant(db: Db, grant: NewGrant): Promise<string> {
  const result = await sql<{ id: string }>`
    insert into public.role_grants (user_id, role, unit_id)
    values (${grant.user}::uuid, ${grant.role}, ${grant.unit}::uuid) returning id`.execute(db);
  return result.rows[0]?.id ?? '';
}

/** How many grants were revoked: 0 when missing, already revoked or not the caller's to revoke. */
export async function revokeGrantRow(db: Db, grant: string): Promise<number> {
  const result = await sql`
    update public.role_grants set revoked_at = now()
    where id = ${grant}::uuid and revoked_at is null`.execute(db);
  return Number(result.numAffectedRows ?? 0);
}

/** How many requests were decided: 0 when missing, not waiting or not the caller's to decide. */
export async function decideChangeRow(
  db: Db,
  request: string,
  change: { readonly status: string; readonly note: string | null },
): Promise<number> {
  const result = await sql`
    update public.access_change_requests
    set status = ${change.status}, decision_note = ${change.note}
    where id = ${request}::uuid and status = 'pending'`.execute(db);
  return Number(result.numAffectedRows ?? 0);
}

/** How many requests were cancelled: 0 unless the caller asked for it and it still waits. */
export async function cancelChangeRow(db: Db, request: string): Promise<number> {
  const result = await sql`
    update public.access_change_requests set status = 'cancelled'
    where id = ${request}::uuid and status = 'pending'`.execute(db);
  return Number(result.numAffectedRows ?? 0);
}

/** The unit of a waiting profile the caller may see: undefined when missing or hidden. */
export async function pendingUnit(
  db: Db,
  user: string,
): Promise<{ unit: string | null } | undefined> {
  const result = await sql<{ unit: string | null }>`
    select unit_id as unit from public.profiles
    where user_id = ${user}::uuid and status = 'pending'`.execute(db);
  return result.rows[0];
}

export interface NewChange {
  readonly kind: string;
  readonly why: string;
  readonly role: string | null;
  readonly unit: string | null;
  readonly grant: string | null;
  readonly details: Readonly<Record<string, string>> | null;
}

/** The new request's id. The private function checks the caller and the rules itself. */
export async function insertChangeRequest(db: Db, change: NewChange): Promise<string> {
  const details = change.details === null ? null : JSON.stringify(change.details);
  const result = await sql<{ id: string }>`
    select private.request_access_change(${change.kind}, ${change.why}, ${change.role},
      ${change.unit}::uuid, ${change.grant}::uuid, ${details}::text::jsonb) as id`.execute(db);
  return result.rows[0]?.id ?? '';
}
