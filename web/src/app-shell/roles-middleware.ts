import { matchRoutes, type MiddlewareFunction } from 'react-router';

import type { Role } from '../data/access.ts';
import { DataError } from '../data/client.ts';
import { identity, permitted } from '../data/rpc.ts';
import { SCREEN_ROUTES } from './route-table.ts';

const TABLE = SCREEN_ROUTES.map((row) => ({ path: row.path, handle: row.handle }));

/** The roles the requested staff screen demands, or undefined when it has none. */
export function rolesForPath(pathname: string): readonly Role[] | undefined {
  return matchRoutes(TABLE, pathname)?.at(-1)?.route.handle.roles;
}

/**
 * One check before any screen loader (router spec 4.2): a user without a matching role gets 403.
 * A signed-out user gets 401 from identity(), which ScreenError turns into the sign-in redirect.
 * The real authorization stays in RLS and the database functions.
 */
export const requireRouteRoles: MiddlewareFunction = async ({ request }) => {
  const roles = rolesForPath(new URL(request.url).pathname);
  if (!roles) return;
  const who = await identity();
  if (!permitted(who.access, roles)) throw new DataError(403);
};
