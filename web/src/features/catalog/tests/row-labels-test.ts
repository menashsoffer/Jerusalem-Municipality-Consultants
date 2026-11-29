import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Membership } from '../../../catalog-model.ts';
import { suppliers } from './fixture.ts';
import { parentCategoryNames, registeredAt, validityText } from '../model/row-labels.ts';

function member(over: Partial<Membership>): Membership {
  const [first] = suppliers();
  const base = first?.memberships[0];
  if (!base) throw Error('missing fixture');
  return { ...base, ...over };
}
function category(id: string, parent: string | null) {
  return {
    categoryId: id,
    categoryName: `קטגוריה ${id}`,
    parentCategoryId: parent,
    parentCategoryName: parent ? `אב ${parent}` : '',
  };
}

describe('parentCategoryNames', () => {
  it('shows parents, first-seen order, each once, at most two', () => {
    const m = member({
      categories: [
        category('a', 'p1'),
        category('b', 'p1'),
        category('c', null),
        category('d', 'p3'),
      ],
    });
    assert.deepEqual(parentCategoryNames([m]), ['אב p1', 'קטגוריה c']);
  });
});

describe('registeredAt', () => {
  it('names the unit, or the registry when there is no unit, and counts the rest', () => {
    const a = member({ unitId: 'u1', unit: 'אגף א', validUntil: null });
    const b = member({ unitId: null, registry: 'מאגר ב' });
    assert.deepEqual(registeredAt([a]), { name: 'אגף א', more: 0, validUntil: null });
    assert.equal(registeredAt([b])?.name, 'מאגר ב');
    assert.equal(registeredAt([a, b, a])?.more, 1);
    assert.equal(registeredAt([]), null);
  });
});

describe('validityText', () => {
  it('says עד for today or later, פג for earlier, and nothing without a date', () => {
    assert.deepEqual(validityText('2026-12-31', '2026-11-16'), { label: 'עד', date: '31.12.2026' });
    assert.equal(validityText('2026-11-16', '2026-11-16')?.label, 'עד');
    assert.deepEqual(validityText('2020-01-05', '2026-11-16'), { label: 'פג', date: '05.01.2020' });
    assert.equal(validityText(null, '2026-11-16'), null);
  });
});
