import type { Kysely } from 'kysely';

import type { Caller, Verify } from './auth.ts';
import type { Database } from './database.ts';

// What the app and every domain's routes receive. Kept here so domains never import app.ts.

export interface AppDeps {
  readonly db: Kysely<Database>;
  readonly verify: Verify;
  /** The current instant as an ISO string; tests pass a fixed one. */
  readonly now: () => string;
  /** Where a failure is recorded; never given form content, contacts or tokens. */
  readonly log?: (entry: { requestId: string; status: number; code: string }) => void;
}

export interface ApiEnv {
  Variables: { caller: Caller; requestId: string };
}
