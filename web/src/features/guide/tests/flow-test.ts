import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { flow, readingOrder } from '../model/flow.ts';
import { processPath, safeUrl, stepAnchor } from '../model/links.ts';
import { PAYMENT, step } from './fixture.ts';

describe('guide flow', () => {
  it('reads depth first from the entry, each branch as one run', () => {
    assert.deepEqual(
      readingOrder(PAYMENT).map((s) => s.id),
      [1, 2, 3, 5, 4],
    );
  });

  it('numbers steps but not the entry, and says where a step continues', () => {
    const items = flow(PAYMENT);
    assert.deepEqual(
      items.map((item) => item.number),
      [null, 1, 2, 3, 4],
    );
    const branch = items.find((item) => item.step.id === 2);
    assert.deepEqual(branch?.jumps, [
      { to: 3, verified: true },
      { to: 4, verified: true },
    ]);
    assert.deepEqual(items.find((item) => item.step.id === 3)?.jumps, []);
    const unverified = items.find((item) => item.step.id === 4);
    assert.deepEqual(unverified?.jumps, [{ to: 5, verified: false }]);
  });

  it('keeps steps nothing reaches, after the ones that are reached', () => {
    const lone = { ...PAYMENT, steps: [...PAYMENT.steps, step(9, [2, 9])], transitions: [] };
    assert.deepEqual(
      readingOrder(lone).map((s) => s.id),
      [1, 9, 2, 3, 4, 5],
    );
  });

  it('opens only web addresses', () => {
    assert.equal(safeUrl({ url: 'https://sp.test/a b' }), 'https://sp.test/a%20b');
    assert.equal(safeUrl({ url: 'mailto:http://bad.test' }), null);
    assert.equal(safeUrl({ url: 'not a url' }), null);
    assert.equal(safeUrl({ url: null }), null);
    assert.equal(processPath(4), '/guide/process/4');
    assert.equal(stepAnchor(4), 'step-4');
  });
});
