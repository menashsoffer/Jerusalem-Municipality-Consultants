import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Supplier } from '../../../catalog-model.ts';
import { nameSortKey, sortByName } from '../model/name-order.ts';

const sup = (id: string, name: string) => ({ id, name }) as unknown as Supplier;

describe('supplier name order', () => {
  it('drops leading digits, quotes, brackets and dots from the key only', () => {
    assert.equal(nameSortKey('"ישרא-טים"'), 'ישרא-טים"');
    assert.equal(nameSortKey('(ניב הורוביץ)'), 'ניב הורוביץ)');
    assert.equal(nameSortKey('101 אדריכלות'), 'אדריכלות');
    assert.equal(nameSortKey('123'), '123');
  });

  it('orders by key and leaves displayed names unchanged', () => {
    const sorted = sortByName([
      sup('1', '(ניב הורוביץ)'),
      sup('2', 'גדעון'),
      sup('3', '101 אדריכלות'),
      sup('4', '"ישרא-טים"'),
    ]);
    const names = sorted.map((x) => x.name);
    assert.deepEqual(names, ['101 אדריכלות', 'גדעון', '"ישרא-טים"', '(ניב הורוביץ)']);
  });

  it('is deterministic for equal keys regardless of input order', () => {
    const list = [sup('1', '.דן'), sup('2', 'דן'), sup('3', 'דן')];
    const first = sortByName(list).map((v) => v.id);
    assert.deepEqual(
      sortByName([...list].reverse()).map((v) => v.id),
      first,
    );
  });
});
