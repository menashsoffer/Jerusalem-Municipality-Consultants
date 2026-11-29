import assert from 'node:assert/strict';
import { test } from 'node:test';

import { registryPath, supplierPath } from '../paths.ts';

test('supplierPath builds the detail path', () => {
  assert.equal(supplierPath(42), '/supplier/42');
  assert.equal(supplierPath('abc'), '/supplier/abc');
});

test('supplierPath encodes reserved characters exactly once', () => {
  const id = 'a/b c%';
  assert.equal(supplierPath(id), `/supplier/${encodeURIComponent(id)}`);
});

test('registryPath builds with and without a version', () => {
  assert.equal(registryPath(undefined), '/registries');
  assert.equal(registryPath('v7'), '/registries/v7');
});
