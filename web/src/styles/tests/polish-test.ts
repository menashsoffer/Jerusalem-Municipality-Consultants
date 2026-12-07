import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

// Small details from make-interfaces-feel-better that DESIGN.md adopted (issue #461).
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const compact = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

it('gives every digit inside <bdi> the same width', () => {
  assert.match(
    compact(read('../base.css')),
    /:where\(bdi\) \{ font-variant-numeric: tabular-nums; \}/,
  );
});

it('balances the lines of headings', () => {
  assert.match(compact(read('../base.css')), /:where\(h1, h2, h3\) \{[^}]*text-wrap: balance;/);
});

it('rounds a status lane around its items: item radius plus the padding between them', () => {
  const lanes = compact(read('../../ui/status-lanes.module.css'));
  const lane = String.raw`\.lane \{[^}]*padding: var\(--space-md\);[^}]*`;
  const around = String.raw`border-radius: calc\(var\(--radius-control\) \+ var\(--space-md\)\);`;
  assert.match(lanes, new RegExp(lane + around));
  assert.match(lanes, /\.item \{[^}]*border-radius: var\(--radius-control\);/);
});

it('rounds the home search button inside its box: box radius less the gap and border', () => {
  const home = compact(read('../../app-shell/home/home.module.css'));
  assert.match(home, /\.search \{[^}]*padding-inline: var\(--space-lg\) var\(--space-xs\);/);
  const inside = String.raw`calc\(var\(--radius-control\) - var\(--space-xs\) - var\(--border-width\)\)`;
  assert.match(home, new RegExp(String.raw`& button \{ border-radius: ` + inside + '; \\}'));
});
