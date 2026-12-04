import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Supplier link writes. Each runs as the caller: the policies decide which rows they may
// touch and the stage_invite, stage_account and stage_document triggers apply the rules.

export async function isAdmin(db: Db): Promise<boolean> {
  const result = await sql<{ admin: boolean }>`select private.is_admin() as admin`.execute(db);
  return result.rows[0]?.admin === true;
}

/** The lower-case address, or the refusal of check_invite (role, supplier, email). */
export async function checkedAddress(db: Db, supplier: string, email: string): Promise<string> {
  const result = await sql<{ address: string }>`
    select private.check_invite(${supplier}::uuid, ${email}) as address`.execute(db);
  return result.rows[0]?.address ?? '';
}

export async function openInvite(db: Db, supplier: string, address: string) {
  const result = await sql<{ id: string }>`
    select id from public.supplier_invites
    where supplier_id = ${supplier}::uuid and email = ${address}
      and accepted_at is null and expires_at > now()`.execute(db);
  return result.rows[0]?.id;
}

/** The trigger checks the caller again and stamps the author. */
export async function insertInvite(db: Db, supplier: string, address: string): Promise<string> {
  const result = await sql<{ id: string }>`
    insert into public.supplier_invites (supplier_id, email)
    values (${supplier}::uuid, ${address}) returning id`.execute(db);
  return result.rows[0]?.id ?? '';
}

export interface AccountChange {
  readonly status: string;
  readonly note: string | null;
  readonly from: string[];
}

/** How many links changed: 0 when missing, not in one of `from`, or not the caller's to decide. */
export async function updateAccount(db: Db, account: string, change: AccountChange) {
  const result = await sql`
    update public.supplier_accounts
    set status = ${change.status}, decision_note = ${change.note}
    where id = ${account}::uuid and status = any(${change.from}::text[])`.execute(db);
  return Number(result.numAffectedRows ?? 0);
}

export interface DocumentChange {
  readonly status: string;
  readonly note: string | null;
  readonly until: string | null;
}

/**
 * How many documents changed. A corrected date goes through document_until, which refuses an
 * invalid or out-of-range day as the old function did; the trigger does the rest.
 */
export async function updateDocument(db: Db, document: string, change: DocumentChange) {
  const result = await sql`
    update public.supplier_documents
    set status = ${change.status}, review_note = ${change.note},
      valid_until = coalesce(
        case when ${change.until}::text is null then null
          else private.document_until(${change.until}::text) end, valid_until)
    where id = ${document}::uuid and status = 'pending'`.execute(db);
  return Number(result.numAffectedRows ?? 0);
}

export async function linkQueue(db: Db): Promise<unknown> {
  const result = await sql<{ rows: unknown }>`select private.link_queue() as rows`.execute(db);
  return result.rows[0]?.rows;
}

export async function documentQueue(db: Db): Promise<unknown> {
  const result = await sql<{ rows: unknown }>`select private.document_queue() as rows`.execute(db);
  return result.rows[0]?.rows;
}

export async function areaAccounts(db: Db, supplier: string): Promise<unknown> {
  const result = await sql<{ rows: unknown }>`
    select private.area_accounts(${supplier}::uuid) as rows`.execute(db);
  return result.rows[0]?.rows;
}
