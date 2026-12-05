import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Supplier identity reads and writes, all as the caller. The helpers check the caller
// themselves; the link request is a plain insert that the stage_link_request trigger decides.

export async function me(db: Db): Promise<unknown> {
  const result = await sql<{ v: unknown }>`select private.portal_me_read() as v`.execute(db);
  return result.rows[0]?.v;
}

export async function find(db: Db, scheme: string, value: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_find(${scheme}, ${value}) as v`.execute(db);
  return result.rows[0]?.v ?? null;
}

export async function accept(db: Db, invite: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_accept(${invite}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

export async function insertLink(db: Db, supplier: string, proof: string | null) {
  const result = await sql<{ account_id: string; status: string }>`
    insert into public.supplier_accounts (supplier_id, proof_path)
    values (${supplier}::uuid, ${proof}) returning id as account_id, status`.execute(db);
  return result.rows[0];
}
