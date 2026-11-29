import { sql, type Kysely, type Transaction } from 'kysely';

import type { Caller } from './auth.ts';
import type { Database } from './database.ts';

// Every request runs in one transaction as the signed-in user, so RLS and grants apply
// exactly as they do for PostgREST (server-layer guide, rule 4). `set local` ends with the
// transaction, so a pooled connection never keeps another person's role or claims.

export type Db = Transaction<Database>;

const STATEMENT_TIMEOUT = '8s';

export function asUser<T>(
  db: Kysely<Database>,
  caller: Caller,
  work: (tx: Db) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(async (tx) => {
    const claims = JSON.stringify(caller.claims);
    await sql`select set_config('request.jwt.claims', ${claims}, true),
      set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true)`.execute(tx);
    await sql`set local role authenticated`.execute(tx);
    return work(tx);
  });
}
