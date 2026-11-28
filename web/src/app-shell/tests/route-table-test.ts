import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { REDIRECTS, SCREEN_ROUTES } from '../route-table.ts';
import { ADMIN_SCREENS } from '../screens.ts';
import { sectionOf } from '../sections.ts';

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const routesSource = read('routes.tsx');
const tableSource = read('route-table.ts');
/** "/registries" for "registries/:version?"; the path without its parameter. */
const baseOf = (path: string) => `/${path.replace(/\/:.*$/, '')}`;
const ADMIN_OVERRIDE = ['addresses', 'supplier-links', 'usage', 'errors'];

/** Path, title and imported module of each titled route block in routes.tsx. */
function parseRoutes() {
  const re =
    /path: '([^']+)',\s*handle: \{ title: '([^']+)' \}[^]*?(?:import\('([^']+)'\)|<Navigate)/g;
  return [...routesSource.matchAll(re)].map((m) => ({ path: m[1], title: m[2], module: m[3] }));
}
const today = new Map(parseRoutes().map((r) => [r.path, r]));

test('the table holds the 18 staff paths with unique ids', () => {
  const paths = SCREEN_ROUTES.map((r) => r.path);
  assert.deepEqual(paths, [
    'catalog',
    'supplier/new',
    'supplier/:id',
    'categories',
    'identifiers',
    'admin',
    'engagement',
    'addresses',
    'start',
    'registries/:version?',
    'load-control',
    'users',
    'supplier-links',
    'thresholds',
    'import',
    'usage',
    'errors',
    'auth',
  ]);
  assert.equal(new Set(SCREEN_ROUTES.map((r) => r.id)).size, SCREEN_ROUTES.length);
});

test('each row matches the title and module of routes.tsx', () => {
  for (const row of SCREEN_ROUTES) {
    const route = today.get(row.path);
    assert.ok(route, row.path);
    assert.equal(row.handle.title, route.title, row.path);
    assert.ok(row.load.toString().includes(`'${route.module ?? ''}'`), row.path);
  }
});

test('sections follow sections.ts, with the admin override', () => {
  for (const row of SCREEN_ROUTES) {
    const base = baseOf(row.path);
    const expected = ADMIN_OVERRIDE.includes(row.path) ? 'admin' : sectionOf(base);
    assert.equal(row.handle.section, expected, row.path);
  }
});

test('roles follow ADMIN_SCREENS and are absent otherwise', () => {
  for (const row of SCREEN_ROUTES) {
    const screen = ADMIN_SCREENS.find((s) => s.to === baseOf(row.path));
    if (screen) assert.deepEqual(row.handle.roles, screen.roles, row.path);
    else assert.ok(!('roles' in row.handle), row.path);
  }
});

test('redirects hold route-check to /engagement', () => {
  assert.deepEqual(REDIRECTS, [{ from: 'route-check', to: '/engagement' }]);
});

test('the table uses no enum and no any', () => {
  assert.doesNotMatch(tableSource, /\benum\b|\bany\b/);
});
