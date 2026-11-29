// Matches a pathname to a route-table row by whole segments, so "/catalogue" never matches
// "catalog". A ":param" segment matches any value; a trailing ":param?" may be absent.
import type { ScreenRoute } from './route-table.ts';

const segmentsOf = (path: string) => path.split('/').filter(Boolean);

/** Whether the pathname is the pattern or extends it by whole segments. */
export function pathMatches(pattern: string, pathname: string): boolean {
  const want = segmentsOf(pattern);
  const have = segmentsOf(pathname);
  return want.every((part, i) => {
    if (part.startsWith(':')) return have[i] !== undefined || part.endsWith('?');
    return have[i] === part;
  });
}

/** The first row whose path is the pathname or a whole-segment prefix of it. */
export function rowFor(pathname: string, rows: readonly ScreenRoute[]): ScreenRoute | undefined {
  return rows.find((row) => pathMatches(row.path, pathname));
}

/** "/registries" for "registries/:version?": the row's path without its parameters. */
export function basePath(row: ScreenRoute): string {
  return `/${segmentsOf(row.path)
    .filter((part) => !part.startsWith(':'))
    .join('/')}`;
}
