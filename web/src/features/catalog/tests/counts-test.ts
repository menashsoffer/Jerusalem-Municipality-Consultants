import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Membership, Supplier } from '../../../catalog-model.ts';
import { countByCategory, countByUnit } from '../model/counts.ts';

/** A membership in category `cat` (child of `parent`) and unit `unit` (id and name). */
function m(cat: string, parent: string | null, unit: string | null): Membership {
  const category = {
    categoryId: cat,
    categoryName: cat,
    parentCategoryId: parent,
    parentCategoryName: parent ?? '',
  };
  return {
    registryId: 'r1',
    registry: 'מאגר',
    fieldId: null,
    field: '',
    searchText: '',
    categories: [category],
    unitId: unit,
    unit: unit ?? '',
    validFrom: null,
    validUntil: null,
    source: null,
    page: null,
    reviewStatus: 'verified',
    registryClosed: false,
  };
}

function s(id: string, memberships: Membership[], inactive = false): Supplier {
  return {
    id,
    name: id,
    inactive: inactive ? { reason: 'x', source: null, changedOn: null } : null,
    memberships,
  } as unknown as Supplier;
}

const asMap = (entries: { key: string; count: number }[]) =>
  Object.fromEntries(entries.map((e) => [e.key, e.count]));

describe('category counts', () => {
  it('rolls sub-categories up, skips inactive, counts a supplier once', () => {
    const list = [
      s('a', [m('p', null, 'u1'), m('p1', 'p', 'u1'), m('p2', 'p', 'u2')]),
      s('b', [m('p1', 'p', 'u1')]),
      s('c', [m('p', null, 'u1')], true),
    ];
    assert.deepEqual(asMap(countByCategory(list)), { p: 2 });
  });
});

describe('unit counts', () => {
  it('counts distinct active suppliers per unit with registry-name fallback', () => {
    const list = [
      s('a', [m('p', null, 'u1'), m('q', null, 'u1')]),
      s('b', [m('p', null, null)]),
      s('c', [m('p', null, 'u1')], true),
    ];
    const entries = countByUnit(list);
    assert.deepEqual(asMap(entries), { u1: 1, r1: 1 });
    assert.equal(entries.find((e) => e.key === 'r1')?.label, 'מאגר');
  });

  it('scopes to a category and sorts by count descending with a label tie-break', () => {
    const list = [
      s('a', [m('p1', 'p', 'u2'), m('x', null, 'u9')]),
      s('b', [m('p', null, 'u2')]),
      s('c', [m('p', null, 'u3')]),
      s('d', [m('p', null, 'u1')]),
    ];
    const keys = countByUnit(list, 'p').map((e) => `${e.key}:${String(e.count)}`);
    assert.deepEqual(keys, ['u2:2', 'u1:1', 'u3:1']);
  });
});
