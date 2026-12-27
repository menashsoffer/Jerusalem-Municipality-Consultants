import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildMap, type Repo, type RouteSource } from '../build.ts';

const FILES: Record<string, string> = {
  'documentation/product-map-he.md': [
    '| בית | `/` | [home](home-he.md) |',
    '| ספק | `/supplier/:id` | [s](supplier-he.md) |',
  ].join('\n'),
  'web/src/app-shell/home/home-page.tsx': [
    "import { rpc } from '../../data/rpc.ts';",
    '<Link to="/supplier/abc">',
    '<Link to={next}>',
    "rpc('home_overview')",
  ].join('\n'),
  'web/src/data/rpc.ts': "export const who = () => rpc('identity');",
  'web/src/features/supplier/supplier-page.tsx': [
    "import { load } from './api/load.ts';",
    "navigate('/');",
    '<Link to="/supplier/other">',
  ].join('\n'),
  'web/src/features/supplier/api/load.ts': "api({ path: 'suppliers/get' }, schema)",
  'web/src/features/supplier/tests/page-test.tsx': "rpc('only_in_tests')",
  'documentation/assistant/help-pack-he.md': 'עמוד: #/supplier/:id\nעמוד: #/',
  'e2e/tests/supplier-test.ts': "await page.goto('/#/supplier/d6');",
  'e2e/support/accounts.ts': "await page.goto('/');",
};

const repo: Repo = {
  read: (path) => FILES[path] ?? '',
  list: (dir) => Object.keys(FILES).filter((f) => f.startsWith(`${dir}/`)),
};

const HOME: RouteSource = {
  id: 'home',
  path: '/',
  title: 'בית',
  area: 'staff',
  section: null,
  roles: undefined,
  file: 'web/src/app-shell/home/home-page.tsx',
  redirectsFrom: [],
};

const ROUTES: RouteSource[] = [
  HOME,
  {
    id: 'supplier-detail',
    path: '/supplier/:id',
    title: 'פרטי ספק',
    area: 'staff',
    section: 'catalog',
    roles: ['editor'],
    file: 'web/src/features/supplier/supplier-page.tsx',
    redirectsFrom: ['/old-supplier'],
  },
];

describe('buildMap', () => {
  const { screens, problems } = buildMap(ROUTES, repo);
  const byId = (id: string) => {
    const screen = screens.find((s) => s.id === id);
    if (!screen) throw new Error(`No screen ${id}`);
    return screen;
  };
  const home = byId('home');
  const supplier = byId('supplier-detail');

  it('lists links, server calls and specs of a shell screen', () => {
    assert.deepEqual(home.links, ['supplier-detail']);
    assert.equal(home.dynamicLinks, 1);
    assert.deepEqual(home.server, { rpc: ['home_overview', 'identity'], api: [] });
    assert.equal(home.roles, 'any');
    assert.deepEqual(home.spec, ['home-he.md']);
    assert.equal(home.scanned, 'web/src/app-shell/home');
  });

  it('scans the whole feature folder but not its tests', () => {
    assert.equal(supplier.scanned, 'web/src/features/supplier');
    assert.deepEqual(supplier.server, { rpc: [], api: ['suppliers/get'] });
    assert.deepEqual(supplier.tests, {
      e2e: ['e2e/tests/supplier-test.ts'],
      unit: ['web/src/features/supplier/tests'],
    });
  });

  it('drops links to itself and adds the system admin to the roles', () => {
    assert.deepEqual(supplier.links, ['home']);
    assert.deepEqual(supplier.roles, ['admin', 'editor']);
    assert.deepEqual(supplier.redirectsFrom, ['/old-supplier']);
  });

  it('adds the assistant field from the covers', () => {
    const covers = { home_overview: { rpc: ['home_overview'], api: [] } };
    const built = buildMap(ROUTES, repo, { covers }).screens;
    assert.deepEqual(built[0]?.assistant, {
      covered: { rpc: { home_overview: ['home_overview'] }, api: {} },
      missing: { rpc: ['identity'], api: [] },
    });
    assert.deepEqual(home.assistant.missing.rpc, ['home_overview', 'identity']);
  });

  it('has no runtime layer without trees', () => {
    assert.equal(home.runtime, null);
  });

  it('puts a screen tree on its screen and any other tree in the states', () => {
    const trees = new Map([
      ['home', { desktop: [{ role: 'button' as const, name: 'חיפוש' }] }],
      ['account-menu-open', { phone: [] }],
    ]);
    const result = buildMap(ROUTES, repo, { trees });
    assert.deepEqual(result.screens[0]?.runtime, trees.get('home'));
    assert.deepEqual(result.states, { 'account-menu-open': { phone: [] } });
  });

  it('reports no problem when every screen has a product map row', () => {
    assert.deepEqual(problems, []);
  });

  it('reports a screen missing from the product map', () => {
    const extra: RouteSource = { ...HOME, id: 'usage', path: '/usage', file: 'x.tsx' };
    const result = buildMap([...ROUTES, extra], repo);
    assert.deepEqual(result.problems, [
      '/usage (usage) has no row in documentation/product-map-he.md',
    ]);
  });

  it('reports a screen that no screen check opens, once there are trees', () => {
    const result = buildMap(ROUTES, repo, { trees: new Map([['home', { phone: [] }]]) });
    assert.deepEqual(result.problems, [
      '/supplier/:id (supplier-detail) is opened by no check in e2e/screens',
    ]);
  });

  it('reports a help pack page that is no screen', () => {
    const files: Record<string, string> = {
      ...FILES,
      'documentation/assistant/help-pack-he.md': 'עמוד: #/gone',
    };
    const result = buildMap(ROUTES, { ...repo, read: (p) => files[p] ?? '' });
    assert.deepEqual(result.problems, [
      'documentation/assistant/help-pack-he.md sends people to #/gone, no screen',
    ]);
  });

  it('matches a redirect path to its screen', () => {
    const files: Record<string, string> = {
      ...FILES,
      'e2e/tests/old-test.ts': "page.goto('/#/old-supplier')",
    };
    const redirectRepo: Repo = {
      ...repo,
      read: (p) => files[p] ?? '',
      list: (d) => Object.keys(files).filter((f) => f.startsWith(`${d}/`)),
    };
    const result = buildMap(ROUTES, redirectRepo);
    assert.ok(result.screens[1]?.tests.e2e.includes('e2e/tests/old-test.ts'));
  });
});
