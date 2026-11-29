import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Role } from '../../data/access.ts';
import { SCREEN_ROUTES } from '../route-table.ts';

/**
 * Roles each screen's database functions require (from requireRoles in the feature api/ files).
 * Admin is implicit in `permitted`, so it is left out. supplier-new has no database call; its
 * roles come from the table's intent.
 */
const DB_ROLES: Record<string, readonly Role[]> = {
  'supplier-new': ['editor', 'unit_manager'],
  categories: [],
  identifiers: [],
  addresses: [],
  registries: ['unit_manager'],
  'load-control': ['auditor'],
  users: ['unit_manager'],
  'supplier-links': [],
  thresholds: [],
  import: [],
  usage: [],
  errors: [],
};

const sorted = (roles: readonly Role[]) => [...roles].sort();

test('handle.roles equals the roles the database functions require', () => {
  for (const [id, roles] of Object.entries(DB_ROLES)) {
    const row = SCREEN_ROUTES.find((r) => r.id === id);
    assert.ok(row, `no route row ${id}`);
    assert.deepEqual(sorted(row.handle.roles ?? []), sorted(roles), id);
  }
});

test('every row with roles is in the list', () => {
  for (const row of SCREEN_ROUTES.filter((r) => r.handle.roles)) {
    assert.ok(row.id in DB_ROLES, `${row.id} missing from DB_ROLES`);
  }
});
