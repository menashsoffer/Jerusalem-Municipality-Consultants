import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { ADMIN_SCREENS } from '../src/app-shell/screens.ts';
import { ROLE_LABELS } from '../src/features/users/model/permissions.ts';

const PACK_URL = new URL('../../documentation/assistant/help-pack-he.md', import.meta.url);
const pack = readFileSync(PACK_URL, 'utf8');
const routesSource = ['routes.tsx', 'route-table.ts']
  .map((f) => readFileSync(new URL(`../src/app-shell/${f}`, import.meta.url), 'utf8'))
  .join('\n');

const topics = pack.split('\n').reduce<string[][]>((all, line) => {
  if (line.startsWith('## ')) all.push([line]);
  else all.at(-1)?.push(line);
  return all;
}, []);
const pageLines = topics.map((t) => t.filter((l) => l.trim() !== '').at(-1) ?? '');
const pagePaths = pageLines.map((l) => /^עמוד: #(\/\S*)$/.exec(l)?.[1]);

function routePaths(): Set<string> {
  const paths = new Set<string>(['/']);
  for (const m of routesSource.matchAll(/(?:path|from): '([^']+)'/g)) {
    const raw = m[1] ?? '';
    if (raw === '*') continue;
    const full = raw.startsWith('/') ? raw : `/${raw}`;
    paths.add(full.replace('?', ''));
    paths.add(full.replace(/\/:[^/]+\?$/, ''));
  }
  return paths;
}

describe('help pack', () => {
  it('has 30 to 45 topics', () => {
    assert.ok(topics.length >= 30 && topics.length <= 45, `topics: ${String(topics.length)}`);
  });

  it('is under 50,000 characters', () => {
    assert.ok(pack.length < 50_000);
  });

  it('ends every topic with a page line for a declared route', () => {
    const routes = routePaths();
    pagePaths.forEach((p, i) => {
      assert.ok(p && routes.has(p), `bad page line: ${pageLines[i] ?? ''}`);
    });
  });

  it('covers every required page', () => {
    const required = [
      ...ADMIN_SCREENS.map((s) => s.to),
      '/',
      '/catalog',
      '/supplier/:id',
      '/supplier/new',
      '/engagement',
      '/route-check',
    ];
    for (const path of required) assert.ok(pagePaths.includes(path), `no topic for ${path}`);
  });

  it('mentions verdict and role labels', () => {
    for (const label of ['מותר', 'לא מותר', 'לבדוק', ...Object.values(ROLE_LABELS)]) {
      assert.ok(pack.includes(label), `missing label ${label}`);
    }
  });

  it('sends threshold questions to the tool in one thresholds topic, with no fixed amounts', () => {
    const ok = topics.some(
      (t, i) =>
        pageLines[i] === 'עמוד: #/thresholds' &&
        t.join('\n').includes('current_threshold') &&
        !/\d{3},\d{3}/u.test(t.join('\n')),
    );
    assert.ok(ok);
  });

  it('has no phone number or email', () => {
    assert.doesNotMatch(pack, /\d(?:-?\d){6,}/);
    assert.doesNotMatch(pack, /\S+@\S+\.\S+/);
  });
});
