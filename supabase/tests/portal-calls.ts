// The /api/portal routes as the user that as() (pglite.ts) set on the connection: the calls
// that replaced the old portal_* SQL functions in these tests (#487). A refusal throws with
// the route's message, as the old function did.
import type { PGlite } from '@electric-sql/pglite';

import { getAsSession, postAsSession } from '../functions/tests/api-support.ts';

type Row = Record<string, unknown>;

/** GET /portal/me, which replaced portal_me. */
export const portalMe = (db: PGlite) => getAsSession(db, '/portal/me') as Promise<Row>;

/** POST /portal<path> with `body`. */
export const portalPost = (db: PGlite, path: string, body: unknown) =>
  postAsSession(db, { path: `/portal${path}`, body }) as Promise<Row>;
