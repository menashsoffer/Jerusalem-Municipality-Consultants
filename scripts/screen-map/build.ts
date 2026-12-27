// Builds the screen map from the route rows and the repository's text (screen-map spec, 2.1).
import { dirname, join, normalize } from 'node:path/posix';
import { matchRoutes } from 'react-router';

import {
  dynamicLinkCount,
  helpPackPaths,
  linkPaths,
  productMapRows,
  relativeImports,
  serverCalls,
  visitedPaths,
} from './sources.ts';
import type { Runtime } from './aria.ts';
import { assistantField, type AssistantField, type Covers } from './assistant.ts';

/** Reads the repository; paths are relative to its root, with forward slashes. */
export interface Repo {
  read: (path: string) => string;
  /** Every file under a folder, recursively. */
  list: (dir: string) => string[];
}

export interface RouteSource {
  id: string;
  path: string;
  title: string;
  area: 'staff' | 'supplier';
  section: string | null;
  /** undefined: any staff member; otherwise these roles, and a system admin always. */
  roles: readonly string[] | undefined;
  file: string;
  redirectsFrom: readonly string[];
}

export interface Screen extends Omit<RouteSource, 'roles' | 'redirectsFrom'> {
  roles: 'any' | string[];
  redirectsFrom: string[];
  scanned: string;
  links: string[];
  dynamicLinks: number;
  server: { rpc: string[]; api: string[] };
  /** Which of the server calls the site assistant also covers (screen-map spec, 2.1). */
  assistant: AssistantField;
  tests: { e2e: string[]; unit: string[] };
  spec: string[];
  /** Controls from the screen checks' accessibility trees; null when no check opens it. */
  runtime: Runtime | null;
}

export interface ScreenMap {
  screens: Screen[];
  /** Trees of opened dialogs and menus, which belong to no single screen row. */
  states: Record<string, Runtime>;
  problems: string[];
}

const FEATURES = 'web/src/features/';
const DATA = 'web/src/data/';
const PRODUCT_MAP = 'documentation/product-map-he.md';
const HELP_PACK = 'documentation/assistant/help-pack-he.md';
const E2E = 'e2e';
const SCREENS = 'e2e/screens';

type Matcher = (path: string) => string | undefined;

function matcherFor(routes: readonly RouteSource[]): Matcher {
  const table = routes.map((r) => ({ path: r.path, id: r.id }));
  const redirects = routes.flatMap((r) => r.redirectsFrom.map((from) => ({ from, id: r.id })));
  return (path) =>
    redirects.find((r) => r.from === path)?.id ?? matchRoutes(table, path)?.at(-1)?.route.id;
}

/** The folder a screen owns: its feature folder, its own app-shell folder, or just the file. */
function scope(file: string): string {
  if (file.startsWith(FEATURES)) return file.split('/').slice(0, 4).join('/');
  return dirname(file) === 'web/src/app-shell' ? file : dirname(file);
}

function scopeFiles(target: string, repo: Repo): string[] {
  if (/\.tsx?$/.test(target)) return [target];
  return repo.list(target).filter((f) => /\.tsx?$/.test(f) && !f.includes('/tests/'));
}

/** The data-layer files a set of files imports directly. */
function dataImports(files: readonly string[], repo: Repo): string[] {
  const found = files.flatMap((file) =>
    relativeImports(repo.read(file)).map((spec) => normalize(join(dirname(file), spec))),
  );
  return [...new Set(found.filter((f) => f.startsWith(DATA)))];
}

function merge(calls: readonly { rpc: string[]; api: string[] }[]) {
  const all = (key: 'rpc' | 'api') => [...new Set(calls.flatMap((c) => c[key]))].sort();
  return { rpc: all('rpc'), api: all('api') };
}

function e2eIndex(repo: Repo, match: Matcher): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const file of repo.list(E2E).filter((f) => f.endsWith('-test.ts'))) {
    const ids = new Set(visitedPaths(repo.read(file)).map(match));
    for (const id of ids) if (id) index.set(id, [...(index.get(id) ?? []), file]);
  }
  return index;
}

function specIndex(repo: Repo, match: Matcher): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const [path, docs] of productMapRows(repo.read(PRODUCT_MAP))) {
    const id = match(path);
    if (id) index.set(id, [...new Set([...(index.get(id) ?? []), ...docs])].sort());
  }
  return index;
}

interface Context {
  repo: Repo;
  match: Matcher;
  e2e: Map<string, string[]>;
  specs: Map<string, string[]>;
  trees: ReadonlyMap<string, Runtime>;
  covers: Covers;
}

function screenFor(route: RouteSource, ctx: Context): Screen {
  const { repo, match } = ctx;
  const scanned = scope(route.file);
  const files = scopeFiles(scanned, repo);
  const sources = files.map((f) => repo.read(f));
  const dataSources = dataImports(files, repo).map((f) => repo.read(f));
  const targets = sources.flatMap(linkPaths).map(match);
  const unitTests = scanned.endsWith('.tsx') ? [] : repo.list(scanned).filter(isUnitTest);
  const server = merge([...sources, ...dataSources].map(serverCalls));
  return {
    ...route,
    roles: route.roles ? ['admin', ...route.roles] : 'any',
    redirectsFrom: [...route.redirectsFrom],
    scanned,
    links: [...new Set(targets.filter((id) => id && id !== route.id) as string[])].sort(),
    dynamicLinks: sources.reduce((n, s) => n + dynamicLinkCount(s), 0),
    server,
    assistant: assistantField(server, ctx.covers),
    tests: { e2e: ctx.e2e.get(route.id) ?? [], unit: [...new Set(unitTests.map(dirname))] },
    spec: ctx.specs.get(route.id) ?? [],
    runtime: ctx.trees.get(route.id) ?? null,
  };
}

function isUnitTest(file: string): boolean {
  return file.includes('/tests/') && /-test\.tsx?$/.test(file);
}

/** One record per screen, plus what is out of step (a screen missing from the product map). */
export function buildMap(
  routes: readonly RouteSource[],
  repo: Repo,
  extra: { trees?: ReadonlyMap<string, Runtime>; covers?: Covers } = {},
): ScreenMap {
  const { trees = new Map<string, Runtime>(), covers = {} } = extra;
  const match = matcherFor(routes);
  const specs = specIndex(repo, match);
  const ctx: Context = { repo, match, e2e: e2eIndex(repo, match), specs, trees, covers };
  const ids = new Set(routes.map((r) => r.id));
  const states = Object.fromEntries(
    [...trees].filter(([name]) => !ids.has(name)).sort(([a], [b]) => a.localeCompare(b)),
  );
  const listed = new Set(productMapRows(repo.read(PRODUCT_MAP)).keys());
  const problems = routes
    .filter((r) => ![...listed].some((path) => match(path) === r.id))
    .map((r) => `${r.path} (${r.id}) has no row in ${PRODUCT_MAP}`);
  const deadHelp = helpPackPaths(repo.read(HELP_PACK)).filter((path) => !match(path));
  // Every screen has an approved tree, so a new one cannot go out unopened (#516).
  if (extra.trees) {
    const unseen = routes.filter((r) => !trees.has(r.id));
    problems.push(...unseen.map((r) => `${r.path} (${r.id}) is opened by no check in ${SCREENS}`));
  }
  problems.push(...deadHelp.map((path) => `${HELP_PACK} sends people to #${path}, no screen`));
  return { screens: routes.map((r) => screenFor(r, ctx)), states, problems };
}
