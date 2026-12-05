// Writes documentation/screen-map/screen-map.json (npm run screen-map), or with --check fails
// when the file is stale or a screen is missing from the product map (npm run screen-map:check).
// documentation/screen-map-spec-he.md explains the map in Hebrew.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, normalize } from 'node:path/posix';

import { buildMap, type Repo, type RouteSource } from './build.ts';
import { runtimeLayer } from './aria.ts';
import { TOOL_COVERS } from '../../supabase/functions/_shared/assistant/coverage.ts';
import { routeTable } from './sources.ts';

const OUT = 'documentation/screen-map/screen-map.json';
const SHELL = 'web/src/app-shell';
const ROUTES_FILE = `${SHELL}/routes.tsx`;
const TABLE_FILE = `${SHELL}/route-table.ts`;
const TREES = 'e2e/screens/baseline';

/** Screens routes.tsx defines outside SCREEN_ROUTES; each import is checked to still be there. */
const EXTRA: readonly (Omit<RouteSource, 'file' | 'redirectsFrom'> & { import: string })[] = [
  {
    id: 'home',
    path: '/',
    title: 'בית',
    area: 'staff',
    section: null,
    roles: undefined,
    import: './home/home-page.tsx',
  },
  {
    id: 'supplier-area',
    path: '/supplier-area',
    title: 'האזור האישי לספקים',
    area: 'supplier',
    section: null,
    roles: undefined,
    import: '../features/supplier-area/supplier-area-page.tsx',
  },
  {
    id: 'supplier-area-login',
    path: '/supplier-area/login',
    title: 'כניסה לספקים',
    area: 'supplier',
    section: null,
    roles: undefined,
    import: './supplier-area-login.tsx',
  },
];

const repo: Repo = {
  read: (path) => readFileSync(path, 'utf8'),
  list: (dir) =>
    existsSync(dir)
      ? readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => join(dir, f))
      : [],
};

function staffRoutes(problems: string[]): RouteSource[] {
  const source = repo.read(TABLE_FILE);
  const { rows, redirects } = routeTable(source);
  const written = source.match(/\n {4}id: '/g)?.length ?? 0;
  if (rows.length !== written) {
    problems.push(`Read ${String(rows.length)} of ${String(written)} rows in ${TABLE_FILE}`);
  }
  return rows.map((row) => ({
    id: row.id,
    path: `/${row.path}`,
    title: row.title,
    area: 'staff',
    section: row.section,
    roles: row.roles,
    file: normalize(join(SHELL, row.import)),
    redirectsFrom: redirects.filter((r) => r.to === `/${row.path}`).map((r) => `/${r.from}`),
  }));
}

function extraRoutes(problems: string[]): RouteSource[] {
  const routesSource = repo.read(ROUTES_FILE);
  return EXTRA.map(({ import: spec, ...rest }) => {
    if (!routesSource.includes(`import('${spec}')`)) {
      problems.push(`${ROUTES_FILE} no longer imports ${spec}; update EXTRA in ${import.meta.url}`);
    }
    return { ...rest, file: normalize(join(SHELL, spec)), redirectsFrom: [] };
  });
}

const problems: string[] = [];
const routes = [...extraRoutes(problems), ...staffRoutes(problems)];
const trees = repo
  .list(TREES)
  .filter((path) => path.endsWith('.aria.yml'))
  .map((path) => ({ path, text: repo.read(path) }));
const map = buildMap(routes, repo, {
  trees: runtimeLayer(trees),
  covers: TOOL_COVERS,
});
problems.push(...map.problems);
const about =
  'See documentation/screen-map-spec-he.md. Each screen has an assistant field: the server ' +
  'calls the site assistant covers (with tool names) and those it does not.';
const text = `${JSON.stringify({ about, screens: map.screens, states: map.states }, null, 2)}\n`;

if (process.argv.includes('--check')) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (current !== text) problems.push(`${OUT} is stale. Run: npm run screen-map`);
} else {
  writeFileSync(OUT, text);
  console.log(`Wrote ${OUT}: ${String(map.screens.length)} screens.`);
}
for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exitCode = 1;
