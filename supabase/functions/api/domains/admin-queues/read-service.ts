import type { Db } from '../../server/db.ts';
import { addressesToCheck, errorCases, loadControl } from './read-queries.ts';
import type { Days } from './read-schemas.ts';

// addresses_to_check, load_control and error_cases (moved from the SQL functions). The refusals
// come from SQL: 42501 answers 403 and 22023 answers 400, as before.

export interface ReadContext {
  readonly db: Db;
}

export const readAddresses = ({ db }: ReadContext) => addressesToCheck(db);
export const readLoadControl = ({ db }: ReadContext) => loadControl(db);
export const readErrorCases = ({ db }: ReadContext, days: Days) => errorCases(db, days);
