import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Membership, Supplier } from '../../../catalog-model.ts';
import { buildFallback, type FallbackCategory } from '../model/fallback.ts';
import type { SearchState } from '../model/search-state.ts';

function m(cat: string, unit: string): Membership {
  return {
    categories: [
      { categoryId: cat, categoryName: `n-${cat}`, parentCategoryId: null, parentCategoryName: '' },
    ],
    unitId: unit,
    unit: `unit-${unit}`,
  } as unknown as Membership;
}

function s(id: string, memberships: Membership[]): Supplier {
  return { id, name: id, aliases: [], inactive: null, memberships } as unknown as Supplier;
}

const suppliers = [s('s1', [m('c1', 'u1')]), s('s2', [m('c1', 'u1'), m('c2', 'u2')])];
const cats: FallbackCategory[] = [
  { id: 'c1', name: 'חשמל ותאורה' },
  { id: 'c2', name: 'תאורה' },
  { id: 'c3', name: 'חשמל' },
  { id: 'c4', name: 'שילוט' },
];
const base: SearchState = { q: '', cat: '', unit: '', all: true };

describe('buildFallback unit drop', () => {
  it('drops the unit and names category, unit and supplier count', () => {
    const state = { ...base, q: 'x', cat: 'c1', unit: 'u2' };
    assert.deepEqual(buildFallback(state, suppliers, cats), {
      kind: 'unit-dropped',
      state: { ...state, unit: '' },
      message: { categoryName: 'חשמל ותאורה', unitName: 'unit-u2', categorySupplierCount: 2 },
    });
  });

  it('does not drop a unit that has a match', () => {
    const state = { ...base, cat: 'c1', unit: 'u1' };
    assert.equal(buildFallback(state, suppliers, cats).kind, 'none');
  });

  it('ignores inactive suppliers', () => {
    const off = { ...suppliers[1], inactive: { reason: 'x' } } as unknown as Supplier;
    const state = { ...base, cat: 'c2', unit: 'u2' };
    const result = buildFallback(state, [s('s1', [m('c1', 'u1')]), off], cats);
    assert.equal(result.kind, 'unit-dropped');
  });
});

describe('buildFallback nearest categories', () => {
  it('ranks by shared words, ties by Hebrew name, up to 3', () => {
    const state = { ...base, q: 'חשמל, תאורה!' };
    const two = { id: 'c6', name: 'תאורה חשמל' };
    const c5 = { id: 'c5', name: 'אור חשמל' };
    const result = buildFallback(state, suppliers, [...cats, c5, two]);
    assert.deepEqual(result, {
      kind: 'nearest-categories',
      categories: [two, c5, { id: 'c3', name: 'חשמל' }],
    });
  });

  it('returns none when no word is shared', () => {
    assert.deepEqual(buildFallback({ ...base, q: 'גינון' }, suppliers, cats), { kind: 'none' });
  });

  it('normalizes niqqud', () => {
    const result = buildFallback({ ...base, q: 'שִׁילּוּט' }, suppliers, cats);
    assert.equal(result.kind === 'nearest-categories' && result.categories[0]?.id, 'c4');
  });
});
