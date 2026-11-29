import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { unitFirst } from '../model/unit-answer.ts';

describe('unitFirst', () => {
  const entries = [
    { key: 'u1', label: 'א', count: 3 },
    { key: 'u2', label: 'ב', count: 1 },
  ];

  it('moves the user unit to the front', () => {
    assert.deepEqual(
      unitFirst(entries, 'u2').map((e) => e.key),
      ['u2', 'u1'],
    );
  });

  it('keeps the order for no unit or an unknown unit', () => {
    assert.equal(unitFirst(entries, null), entries);
    assert.equal(unitFirst(entries, 'zz'), entries);
  });
});
