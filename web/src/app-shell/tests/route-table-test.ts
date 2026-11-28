import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { REDIRECTS, SCREEN_ROUTES } from '../route-table.ts';
import { ADMIN_SCREENS } from '../screens.ts';
import { sectionOf } from '../sections.ts';

const tableSource = readFileSync(new URL('../route-table.ts', import.meta.url), 'utf8');
/** "/registries" for "registries/:version?"; the path without its parameter. */
const baseOf = (path: string) => `/${path.replace(/\/:.*$/, '')}`;
const ADMIN_OVERRIDE = ['addresses', 'supplier-links', 'usage', 'errors'];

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

test('the table keeps the path and title pairs from before', () => {
  const pairs = SCREEN_ROUTES.map((r) => [r.path, r.handle.title]);
  assert.deepEqual(pairs, [
    ['catalog', 'איתור ספקים'],
    ['supplier/new', 'הוספת ספק'],
    ['supplier/:id', 'פרטי ספק'],
    ['categories', 'בקשות קטגוריה'],
    ['identifiers', 'מועמדי מזהה ספק'],
    ['admin', 'ניהול'],
    ['engagement', 'בקשות התקשרות'],
    ['addresses', 'כתובות לבדיקה'],
    ['start', 'איך מתחילים'],
    ['registries/:version?', 'אימות מאגרים'],
    ['load-control', 'בקרת טעינה'],
    ['users', 'משתמשים ותפקידים'],
    ['supplier-links', 'שיוכים לאזור האישי'],
    ['thresholds', 'אישור הסף החודשי'],
    ['import', 'קליטת ספקים מאקסל'],
    ['usage', 'שימוש באתר'],
    ['errors', 'שגיאות באתר'],
    ['auth', 'כניסה והרשאות'],
  ]);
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
