import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The people of a supplier, as the caller. The list and the two lookups are helpers that
// check the caller is an owner; the writes are plain updates and inserts that the owner
// policies and the stage_invite, stage_invite_update and stage_account triggers decide.

export async function members(db: Db, supplier: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_members_read(${supplier}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

/** Refuses with 42501 unless the caller is an owner of the supplier (staff are not). */
export async function requireOwner(db: Db, supplier: string): Promise<void> {
  await sql`select private.require_portal_owner(${supplier}::uuid)`.execute(db);
}

export async function openInvite(db: Db, supplier: string, address: string) {
  const result = await sql<{ id: string }>`
    select id from public.supplier_invites
    where supplier_id = ${supplier}::uuid and email = lower(trim(${address}))
      and accepted_at is null and expires_at > now()`.execute(db);
  return result.rows[0]?.id;
}

export async function setInviteRole(db: Db, invite: string, role: string): Promise<void> {
  await sql`update public.supplier_invites set role = ${role} where id = ${invite}::uuid`.execute(
    db,
  );
}

export async function insertInvite(
  db: Db,
  invite: { supplier: string; address: string; role: string },
) {
  const result = await sql<{ id: string }>`
    insert into public.supplier_invites (supplier_id, email, role)
    values (${invite.supplier}::uuid, ${invite.address}, ${invite.role}) returning id`.execute(db);
  return result.rows[0]?.id;
}

export async function inviteSupplier(db: Db, invite: string): Promise<string | null> {
  const result = await sql<{ v: string | null }>`
    select private.portal_invite_supplier(${invite}::uuid) as v`.execute(db);
  return result.rows[0]?.v ?? null;
}

export async function expireInvite(db: Db, invite: string): Promise<number> {
  const result = await sql`
    update public.supplier_invites set expires_at = now() where id = ${invite}::uuid
    returning id`.execute(db);
  return result.rows.length;
}

export async function accountSupplier(db: Db, account: string): Promise<string | null> {
  const result = await sql<{ v: string | null }>`
    select private.portal_account_supplier(${account}::uuid) as v`.execute(db);
  return result.rows[0]?.v ?? null;
}

// The trigger stamps the decision and the fixed note; the note here only has to be present.
export async function revokeAccount(db: Db, account: string): Promise<number> {
  const result = await sql`
    update public.supplier_accounts set status = 'revoked', decision_note = 'removed'
    where id = ${account}::uuid returning id`.execute(db);
  return result.rows.length;
}
