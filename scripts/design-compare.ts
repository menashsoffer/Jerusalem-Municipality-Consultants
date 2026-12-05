// npm run design:compare -- <screen-id>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { controls } from './screen-map/aria.ts';
import { compareControls } from './screen-map/design-compare.ts';
import {
  baselinePath,
  DEVICES,
  missingFiles,
  mockupPath,
} from './screen-map/design-compare-paths.ts';
import { renderReport } from './screen-map/design-compare-report.ts';
import { snapshots } from './screen-map/design-compare-render.ts';
import type { Gaps } from './screen-map/design-compare.ts';

const screenId = process.argv[2];
if (!screenId) {
  console.error('Usage: npm run design:compare -- <screen-id>');
  process.exit(1);
}
const errors = missingFiles(screenId, existsSync);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const shots = await snapshots(mockupPath(screenId), DEVICES);
const results: Record<string, Gaps> = {};
for (const device of DEVICES) {
  const screen = controls(readFileSync(baselinePath(screenId, device), 'utf8'));
  results[device] = compareControls(controls(shots[device] ?? ''), screen);
}
mkdirSync('design-compare', { recursive: true });
const out = `design-compare/${screenId}.md`;
writeFileSync(out, renderReport(screenId, results));
console.log(`Wrote ${out}`);
