import { matchRoutes, type MiddlewareFunction } from 'react-router';

import { DataError } from '../data/client.ts';
import { identity, permitted } from '../data/rpc.ts';
import { SCREEN_ROUTES } from './route-table.ts';
import type { RouteHandle } from './route-table.ts';

const ROWS = SCREEN_ROUTES.map((row) => ({ path: `/${row.path}`, handle: row.handle }));

/** The in-app path: the hash router keeps it after "#", other routers in the pathname. */
export function appPath(url: URL): string {
  if (!url.hash.startsWith('#/')) return url.pathname;
  return url.hash.slice(1).split(/[?#]/)[0] ?? '/';
}

export function handleOf(pathname: string): RouteHandle | undefined {
  return matchRoutes(ROWS, pathname)?.[0]?.route.handle;
}

/** One check before any screen loader (router spec 4.2). The database still enforces roles. */
export const requireRouteRoles: MiddlewareFunction = async ({ request }, next) => {
  const roles = handleOf(appPath(new URL(request.url)))?.roles;
  if (roles) {
    const who = await identity();
    if (!permitted(who.access, roles)) throw new DataError(403);
  }
  await next();
};
