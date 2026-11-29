import { matchRoutes } from 'react-router';
import { REDIRECTS, SCREEN_ROUTES } from './route-table.ts';

// The "*" catch-all is left out on purpose: it would match any made-up path.
const KNOWN_PATHS = [
  '/',
  '/supplier-area',
  '/supplier-area/login',
  ...SCREEN_ROUTES.map((r) => `/${r.path}`),
  ...REDIRECTS.map((r) => `/${r.from}`),
];
const ROUTES = KNOWN_PATHS.map((path) => ({ path }));

const FIXED_LINK = /\b(?:to="(\/[^"]*)"|href="#(\/[^"]*)")/g;

/** Fixed paths written as to="/..." or href="#/..." (dynamic to={...} is not checked). */
export function fixedLinkPaths(source: string): string[] {
  return [...source.matchAll(FIXED_LINK)].map((m) => m[1] ?? m[2] ?? '');
}

/** The paths that match no route; query and hash parts are ignored. */
export function unmatchedPaths(paths: readonly string[]): string[] {
  return paths.filter((p) => !matchRoutes(ROUTES, p.split(/[?#]/)[0] ?? p));
}
