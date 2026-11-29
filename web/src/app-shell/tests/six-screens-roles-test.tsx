// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FILES = [
  'addresses/api/addresses.ts',
  'categories/api/requests.ts',
  'errors/api/errors.ts',
  'excel-import/api/import.ts',
  'identifiers/api/candidates.ts',
  'load-control/api/control.ts',
  'registries/api/registries.ts',
  'supplier-links/api/documents.ts',
  'supplier-links/api/links.ts',
  'thresholds/api/proposals.ts',
  'usage/api/usage.ts',
  'users/api/users.ts',
];

describe('role checks live in the middleware only', () => {
  it.each(FILES)('%s does not call requireRoles', (file) => {
    const source = readFileSync(new URL(`../../features/${file}`, import.meta.url), 'utf8');
    expect(source).not.toContain('requireRoles');
  });
});
