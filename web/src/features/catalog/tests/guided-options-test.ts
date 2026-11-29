import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { flattenSuggestions, moveActive, rankCategories } from '../model/guided-options.ts';

describe('guided options', () => {
  it('flattens suggestions in group order with unique ids', () => {
    const options = flattenSuggestions(
      {
        categories: [{ id: 'c1', name: 'הנדסה', count: 3 }],
        suppliers: [{ id: 's1', name: 'ספק', unit: 'אגף' }],
        units: [{ id: 'u1', name: 'אגף' }],
      },
      'p',
    );
    assert.deepEqual(
      options.map((o) => [o.kind, o.id, o.domId]),
      [
        ['category', 'c1', 'p-option-0'],
        ['supplier', 's1', 'p-option-1'],
        ['unit', 'u1', 'p-option-2'],
      ],
    );
  });

  it('moves the active index and wraps at both ends', () => {
    assert.equal(moveActive(-1, 1, 3), 0);
    assert.equal(moveActive(-1, -1, 3), 2);
    assert.equal(moveActive(2, 1, 3), 0);
    assert.equal(moveActive(0, -1, 3), 2);
    assert.equal(moveActive(0, 1, 0), -1);
  });

  it('ranks categories by count, then name', () => {
    const ranked = rankCategories([
      { key: 'a', label: 'ב', count: 1 },
      { key: 'b', label: 'ג', count: 5 },
      { key: 'c', label: 'א', count: 1 },
    ]);
    assert.deepEqual(
      ranked.map((e) => e.key),
      ['b', 'c', 'a'],
    );
  });
});
