import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The private read functions keep the role check inside (the tables have no policies for the
// caller). They run as the caller, so a refusal comes back as 42501 or 22023.

export async function addressesToCheck(db: Db): Promise<unknown> {
  const result = await sql<{ v: unknown }>`select private.addresses_to_check() as v`.execute(db);
  return result.rows[0]?.v;
}

export async function loadControl(db: Db): Promise<unknown> {
  const result = await sql<{ v: unknown }>`select private.load_control() as v`.execute(db);
  return result.rows[0]?.v;
}

/** Rows as JSON, so the bigint id and the time read the same as from the old function. */
export async function errorCases(db: Db, days: number | null): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) as v
    from private.error_cases(${days}::integer) e`.execute(db);
  return result.rows[0]?.v;
}
