import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Kind suggestions write to suppliers and change requests the caller may not write directly,
// so the private functions run as their owner and check the caller's role themselves.

export async function suggestKinds(db: Db): Promise<unknown> {
  const result = await sql<{ v: unknown }>`select private.suggest_supplier_kinds() as v`.execute(
    db,
  );
  return result.rows[0]?.v;
}

/** What became of the suggestion: rejected, outdated, or the kind change's status. */
export async function decideKind(db: Db, target: string, accept: boolean): Promise<string> {
  const result = await sql<{ v: string }>`
    select private.decide_kind_suggestion(${target}::uuid, ${accept}) as v`.execute(db);
  return result.rows[0]?.v ?? '';
}
