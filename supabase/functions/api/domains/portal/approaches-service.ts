import type { Db } from '../../server/db.ts';
import { approaches } from './approaches-queries.ts';

// The approaches of a supplier (moved from portal_approaches).

export interface Context {
  readonly db: Db;
}

export const listApproaches = ({ db }: Context, supplier: string) => approaches(db, supplier);
