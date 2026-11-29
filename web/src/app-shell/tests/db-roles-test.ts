import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SCREEN_ROUTES } from '../route-table.ts';

// Roles each screen's database functions require, from the requireRoles calls in the feature
// api/ files. "admin" is implicit in the database check and left out of both sides.
const DB_ROLES: Record<string, readonly string[]> = {
  categories: [],
  identifiers: [],
  addresses: [],
  'supplier-links': [],
  thresholds: [],
  import: [],
  usage: [],
  errors: [],
  registries: ['unit_manager'],
  users: ['unit_manager'],
  'load-control': ['auditor'],
  'supplier-new': ['editor', 'unit_manager'],
};

test('handle.roles equals the roles the database requires, for every listed row', () => {
  for (const [id, roles] of Object.entries(DB_ROLES)) {
    const row = SCREEN_ROUTES.find((r) => r.id === id);
    assert.ok(row, `row ${id} exists`);
    const have = (row.handle.roles ?? []).filter((r) => r !== 'admin');
    assert.deepEqual([...have].sort(), [...roles].sort(), id);
  }
});

test('every row with roles is in the list', () => {
  for (const row of SCREEN_ROUTES) {
    if (row.handle.roles) assert.ok(row.id in DB_ROLES, `${row.id} missing from DB_ROLES`);
  }
});
