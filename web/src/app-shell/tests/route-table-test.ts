import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { REDIRECTS, SCREEN_ROUTES } from '../route-table.ts';

const tableSource = readFileSync(new URL('../route-table.ts', import.meta.url), 'utf8');

test('the table holds the 20 staff paths with unique ids', () => {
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
    'guide/:menu?',
    'guide/process/:id',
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
    ['guide/:menu?', 'תהליכי התקשרות ותשלום'],
    ['guide/process/:id', 'תהליך התקשרות ותשלום'],
    ['auth', 'כניסה והרשאות'],
  ]);
});

test('every admin-section row except the admin home lists its roles', () => {
  for (const row of SCREEN_ROUTES) {
    if (row.handle.section === 'admin' && row.id !== 'admin') {
      assert.ok(Array.isArray(row.handle.roles), row.path);
    }
  }
});

test('redirects hold route-check to /engagement', () => {
  assert.deepEqual(REDIRECTS, [{ from: 'route-check', to: '/engagement' }]);
});

test('the table uses no enum and no any', () => {
  assert.doesNotMatch(tableSource, /\benum\b|\bany\b/);
});
