import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  dynamicLinkCount,
  helpPackPaths,
  linkPaths,
  productMapRows,
  relativeImports,
  routeTable,
  serverCalls,
  visitedPaths,
} from '../sources.ts';

describe('serverCalls', () => {
  it('finds database functions and api paths, once each and sorted', () => {
    const source = [
      "await rpc('load_control', {});",
      "rpc<Row[]>('home_overview')",
      "rpc('load_control')",
      "api({ path: 'approaches/list', body }, schema)",
    ].join('\n');
    assert.deepEqual(serverCalls(source), {
      rpc: ['home_overview', 'load_control'],
      api: ['approaches/list'],
    });
  });

  it('ignores the definition of rpc itself', () => {
    const source = 'export async function rpc<K extends keyof AdminRpc, T>(name: K) {}';
    assert.deepEqual(serverCalls(source), { rpc: [], api: [] });
  });
});

describe('linkPaths', () => {
  it('reads to, href and navigate, without query or hash', () => {
    const source = [
      '<Link to="/catalog?all=1">',
      "<Link to={'/engagement'}>",
      '<a href="#/start">',
      "navigate('/supplier/new')",
    ].join('\n');
    assert.deepEqual(linkPaths(source), ['/catalog', '/engagement', '/start', '/supplier/new']);
  });

  it('skips links that are not fixed paths', () => {
    assert.deepEqual(linkPaths('<a href="https://example.org">'), []);
  });
});

describe('dynamicLinkCount', () => {
  it('counts computed targets only', () => {
    const source = "<Link to={path}> <Link to={'/x'}> navigate(target) navigate('/y')";
    assert.equal(dynamicLinkCount(source), 2);
  });
});

describe('visitedPaths', () => {
  it('reads page.goto with and without the hash, and screen paths', () => {
    const source = [
      "await page.goto('/#/users');",
      'await page.goto(`/#/catalog?q=${q}`);',
      "{ name: 'admin', path: '/admin', ready }",
    ].join('\n');
    assert.deepEqual(visitedPaths(source), ['/admin', '/catalog', '/users']);
  });
});

describe('relativeImports', () => {
  it('keeps relative TypeScript imports only', () => {
    const source = [
      "import { a } from '../data/rpc.ts';",
      "import { b } from 'react-router';",
      "import type { C } from './c.tsx';",
    ].join('\n');
    assert.deepEqual(relativeImports(source), ['../data/rpc.ts', './c.tsx']);
  });
});

describe('productMapRows', () => {
  it('maps each table path to the documents its row links to', () => {
    const markdown = [
      '| מסך | כתובת | אפיון |',
      '|---|---|---|',
      '| איתור | `/catalog` | [a](a-he.md), [b](b-he.md) |',
      '| ניהול | `/admin` | בלי מסמך |',
      'שורה רגילה עם `/start`',
    ].join('\n');
    assert.deepEqual(
      [...productMapRows(markdown)],
      [
        ['/catalog', ['a-he.md', 'b-he.md']],
        ['/admin', []],
      ],
    );
  });
});

describe('routeTable', () => {
  const source = [
    'export const SCREEN_ROUTES: readonly ScreenRoute[] = [',
    '  {',
    "    id: 'catalog',",
    "    path: 'catalog',",
    "    handle: { title: 'איתור ספקים', section: 'catalog' },",
    "    load: () => import('../features/catalog/catalog-page.tsx'),",
    '  },',
    '  {',
    "    id: 'usage',",
    "    path: 'usage',",
    "    handle: { title: 'שימוש באתר', section: 'admin', roles: ['auditor', 'unit_manager'] },",
    "    load: () => import('../features/usage/usage-page.tsx'),",
    '  },',
    '  {',
    "    id: 'start',",
    "    path: 'start',",
    "    handle: { title: 'איך מתחילים', section: null, roles: [] },",
    "    load: () => import('../features/start/start-page.tsx'),",
    '  },',
    '  {',
    "    id: 'broken',",
    '  },',
    '];',
    "export const REDIRECTS = [{ from: 'route-check', to: '/engagement' }];",
  ].join('\n');
  const { rows, redirects } = routeTable(source);

  it('reads each complete row, with its roles', () => {
    assert.deepEqual(rows, [
      {
        id: 'catalog',
        path: 'catalog',
        title: 'איתור ספקים',
        section: 'catalog',
        roles: undefined,
        import: '../features/catalog/catalog-page.tsx',
      },
      {
        id: 'usage',
        path: 'usage',
        title: 'שימוש באתר',
        section: 'admin',
        roles: ['auditor', 'unit_manager'],
        import: '../features/usage/usage-page.tsx',
      },
      {
        id: 'start',
        path: 'start',
        title: 'איך מתחילים',
        section: null,
        roles: [],
        import: '../features/start/start-page.tsx',
      },
    ]);
  });

  it('reads the redirects', () => {
    assert.deepEqual(redirects, [{ from: 'route-check', to: '/engagement' }]);
  });
});

describe('helpPackPaths', () => {
  it('reads each page line once', () => {
    const markdown = ['## חיפוש', 'עמוד: #/catalog', 'טקסט #/start', 'עמוד: #/catalog', 'עמוד: #/'];
    assert.deepEqual(helpPackPaths(markdown.join('\n')), ['/', '/catalog']);
  });
});
