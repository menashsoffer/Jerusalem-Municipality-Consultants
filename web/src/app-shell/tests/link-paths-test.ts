import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { fixedLinkPaths, unmatchedPaths } from '../link-scan.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'tests' ? [] : sourceFiles(full);
    return entry.name.endsWith('.tsx') && !entry.name.includes('-test.') ? [full] : [];
  });
}

test('every fixed internal link in the site matches a route', () => {
  for (const file of sourceFiles(root)) {
    const bad = unmatchedPaths(fixedLinkPaths(readFileSync(file, 'utf8')));
    assert.deepEqual(bad, [], file);
  }
});

test('a made-up path in a fixture is reported', () => {
  const fixture = new URL('./fixtures/broken-link.fixture.txt', import.meta.url);
  const found = fixedLinkPaths(readFileSync(fixture, 'utf8'));
  assert.deepEqual(unmatchedPaths(found), ['/no-such-page']);
});

test('href="#/..." links are scanned and known paths pass', () => {
  const found = fixedLinkPaths('<a href="#/catalog">a</a><a href="#/nope">b</a><Link to="/start">');
  assert.deepEqual(found, ['/catalog', '/nope', '/start']);
  assert.deepEqual(unmatchedPaths(found), ['/nope']);
});
