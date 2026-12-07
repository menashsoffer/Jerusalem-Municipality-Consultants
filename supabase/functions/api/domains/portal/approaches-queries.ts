import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The approaches of a supplier, as the caller. A helper that checks the caller is linked to
// the supplier; approach_responses itself stays closed (sealed offers).

export async function approaches(db: Db, supplier: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_approaches_read(${supplier}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}
