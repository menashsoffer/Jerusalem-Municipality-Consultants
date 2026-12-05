import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Control } from '../aria.ts';
import { compareControls } from '../design-compare.ts';
import { missingFiles } from '../design-compare-paths.ts';
import { renderReport } from '../design-compare-report.ts';

const h1: Control = { role: 'heading', name: 'כותרת', level: 1 };
const btn: Control = { role: 'button', name: 'שמור' };
const link: Control = { role: 'link', name: 'בית' };

describe('compareControls', () => {
  it('finds no gaps in identical lists', () => {
    const gaps = compareControls([h1, btn], [h1, btn]);
    assert.deepEqual(gaps, { missing: [], extra: [], levelDiffs: [] });
  });
  it('reports a control only in the mockup as missing', () => {
    assert.deepEqual(compareControls([h1, btn], [h1]).missing, [btn]);
  });
  it('reports a control only on the screen as extra', () => {
    assert.deepEqual(compareControls([h1], [h1, link]).extra, [link]);
  });
  it('reports the same heading at another level', () => {
    const gaps = compareControls([h1], [{ ...h1, level: 2 }]);
    assert.deepEqual(gaps.levelDiffs, [{ name: 'כותרת', mockup: 1, screen: 2 }]);
    assert.equal(gaps.missing.length + gaps.extra.length, 0);
  });
  it('ignores order', () => {
    const gaps = compareControls([h1, btn, link], [link, h1, btn]);
    assert.deepEqual(gaps, { missing: [], extra: [], levelDiffs: [] });
  });
  it('counts duplicate names once per occurrence', () => {
    assert.deepEqual(compareControls([btn, btn], [btn]).missing, [btn]);
  });
});

describe('renderReport', () => {
  const clean = { missing: [], extra: [], levelDiffs: [] };
  it('has a section per device, names them and says no gaps', () => {
    const gaps = compareControls([btn], []);
    const md = renderReport('catalog', { phone: clean, desktop: gaps });
    assert.match(md, /Devices compared: phone, desktop/);
    assert.match(md, /## phone\n\nNo gaps\./);
    assert.match(md, /## desktop/);
    assert.match(md, /`button` `שמור`/);
  });
});

describe('missingFiles', () => {
  it('names a missing mockup', () => {
    const errors = missingFiles('x', (p) => !p.endsWith('.html'));
    assert.deepEqual(errors, ['Missing file: documentation/design/mockups/x.html']);
  });
  it('names a missing baseline of one device', () => {
    const errors = missingFiles('x', (p) => !p.includes('screens-desktop'));
    assert.deepEqual(errors, ['Missing file: e2e/screens/baseline/screens-desktop/x.aria.yml']);
  });
  it('returns nothing when all exist', () => {
    assert.deepEqual(
      missingFiles('x', () => true),
      [],
    );
  });
});
