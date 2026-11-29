import assert from 'node:assert/strict';
import { it } from 'node:test';

import { basePath, pathMatches, rowFor } from '../route-match.ts';
import { SCREEN_ROUTES } from '../route-table.ts';

it('matches whole segments, params and a trailing optional param', () => {
  assert.equal(rowFor('/supplier/new', SCREEN_ROUTES)?.id, 'supplier-new');
  assert.equal(rowFor('/supplier/8f1c', SCREEN_ROUTES)?.id, 'supplier-detail');
  assert.equal(rowFor('/registries', SCREEN_ROUTES)?.id, 'registries');
  assert.equal(rowFor('/registries/v2', SCREEN_ROUTES)?.id, 'registries');
  assert.equal(rowFor('/admin/extra', SCREEN_ROUTES)?.id, 'admin');
});

it('does not match a shared prefix or an unknown path', () => {
  assert.equal(rowFor('/catalogue', SCREEN_ROUTES), undefined);
  assert.equal(rowFor('/no-such-screen', SCREEN_ROUTES), undefined);
  assert.equal(pathMatches('supplier/:id', '/supplier'), false);
});

it('drops parameters from a row path', () => {
  const row = SCREEN_ROUTES.find((r) => r.id === 'registries');
  assert.ok(row);
  assert.equal(basePath(row), '/registries');
});
