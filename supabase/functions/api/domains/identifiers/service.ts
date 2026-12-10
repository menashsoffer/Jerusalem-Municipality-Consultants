import type { Db } from '../../server/db.ts';
import { decideKind, suggestKinds } from './queries.ts';
import type { KindDecision } from './schemas.ts';

// Supplier kind suggestions (moved from suggest_supplier_kinds and decide_kind_suggestion).

export interface Context {
  readonly db: Db;
}

export const suggest = ({ db }: Context) => suggestKinds(db);

export async function decide({ db }: Context, input: KindDecision) {
  return { status: await decideKind(db, input.target, input.accept) };
}
