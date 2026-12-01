// What the screen map reads out of source text (documentation/screen-map-spec-he.md, 2.1).
// Pure functions over strings, so each pattern has a test; generate.ts does the file reading.

const RPC_CALL = /\brpc(?:<[^>]*>)?\(\s*['"]([a-z_]+)['"]/g;
const API_CALL = /\bapi(?:<[^>]*>)?\(\s*\{\s*path:\s*['"]([a-z/_-]+)['"]/g;
const FIXED_LINK = /\bto=\{?['"`](\/[^'"`]*)['"`]|href=['"]#(\/[^'"]*)['"]/g;
const NAVIGATE = /\bnavigate\(\s*['"`](\/[^'"`$]*)['"`]/g;
const DYNAMIC_LINK = /\b(?:to=\{(?!['"`])|navigate\(\s*(?!['"`]))/g;
const VISIT = /\bgoto\(\s*['"`](?:\/#)?(\/[^'"`?$]*)|\bpath:\s*'(\/[^'?]*)'/g;
const IMPORT_FROM = /\bfrom\s+'([^']+\.tsx?)'/g;
const TABLE_ROW = /^\|(.*)\|\s*$/;
const ROW_PATH = /`(\/[^`]*)`/;
const DOC_LINK = /\]\(([^)]+\.md)\)/g;

function captures(source: string, pattern: RegExp): string[] {
  return [...source.matchAll(pattern)].map((m) => m.slice(1).find(Boolean) ?? '');
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

/** The database functions and api paths a file calls. */
export function serverCalls(source: string): { rpc: string[]; api: string[] } {
  return { rpc: unique(captures(source, RPC_CALL)), api: unique(captures(source, API_CALL)) };
}

/** Fixed paths a file links or navigates to; query and hash parts are dropped. */
export function linkPaths(source: string): string[] {
  const paths = [...captures(source, FIXED_LINK), ...captures(source, NAVIGATE)];
  return unique(paths.map((p) => p.split(/[?#]/)[0] ?? p));
}

/** How many links or navigations in a file have a computed target. */
export function dynamicLinkCount(source: string): number {
  return [...source.matchAll(DYNAMIC_LINK)].length;
}

/** Paths a browser test opens, with or without the hash prefix. */
export function visitedPaths(source: string): string[] {
  return unique(captures(source, VISIT));
}

/** Relative .ts/.tsx imports of a file, as written. */
export function relativeImports(source: string): string[] {
  return captures(source, IMPORT_FROM).filter((p) => p.startsWith('.'));
}

/** Each path in the product map's tables, with the documents its row links to. */
export function productMapRows(markdown: string): Map<string, string[]> {
  const rows = new Map<string, string[]>();
  for (const line of markdown.split('\n')) {
    const cells = TABLE_ROW.exec(line)?.[1];
    const path = cells ? ROW_PATH.exec(cells)?.[1] : undefined;
    if (!cells || !path) continue;
    rows.set(path, unique(captures(cells, DOC_LINK)));
  }
  return rows;
}

/** The site pages the assistant's help pack sends people to (its "עמוד: #/..." lines). */
export function helpPackPaths(markdown: string): string[] {
  return unique(captures(markdown, /^עמוד: #(\/\S*)$/gm));
}

/** A row of SCREEN_ROUTES in route-table.ts, read as text so the script needs no JSX. */
export interface RouteRow {
  id: string;
  path: string;
  title: string;
  section: string | null;
  roles: string[] | undefined;
  import: string;
}

const ROW_START = /\n {2}\{\n {4}id: /;
const field = (block: string, name: string) => new RegExp(`\\b${name}: '([^']*)'`).exec(block)?.[1];

function routeRow(block: string): RouteRow | undefined {
  const id = /^'([^']+)'/.exec(block)?.[1];
  const path = field(block, 'path');
  const title = field(block, 'title');
  const spec = /import\('([^']+)'\)/.exec(block)?.[1];
  if (!id || path === undefined || !title || !spec) return undefined;
  const roles = /\broles: \[([^\]]*)\]/.exec(block)?.[1];
  return {
    id,
    path,
    title,
    section: field(block, 'section') ?? null,
    roles: roles === undefined ? undefined : captures(roles, /'([^']+)'/g),
    import: spec,
  };
}

/** The SCREEN_ROUTES rows and REDIRECTS of route-table.ts. */
export function routeTable(source: string): {
  rows: RouteRow[];
  redirects: { from: string; to: string }[];
} {
  const [, ...blocks] = source.split(ROW_START);
  const rows = blocks.map(routeRow).filter((row): row is RouteRow => row !== undefined);
  const redirects = [...source.matchAll(/\{ from: '([^']+)', to: '([^']+)' \}/g)].map((m) => ({
    from: m[1] ?? '',
    to: m[2] ?? '',
  }));
  return { rows, redirects };
}
