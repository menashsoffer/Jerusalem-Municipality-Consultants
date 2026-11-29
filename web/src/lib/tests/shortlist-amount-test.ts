import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clearAmount,
  formatAmount,
  parseAmount,
  setAmount,
  storedAmount,
} from '../shortlist-amount.ts';

const KEY = 'consultants-shortlist-amount-v1';

function fakeStorage(fail = false) {
  const values = new Map<string, string>();
  const guard = () => {
    if (fail) throw new Error('blocked');
  };
  const fake = {
    getItem: (key: string) => (guard(), values.get(key) ?? null),
    setItem: (key: string, value: string) => (guard(), values.set(key, value)),
    removeItem: (key: string) => (guard(), values.delete(key)),
  };
  Object.defineProperty(globalThis, 'sessionStorage', { value: fake, configurable: true });
  return values;
}

describe('shortlist amount', () => {
  it('accepts only whole non-negative numbers within the limit', () => {
    assert.equal(parseAmount(0), 0);
    assert.equal(parseAmount(250000), 250000);
    assert.equal(parseAmount(-1), null);
    assert.equal(parseAmount(1.5), null);
    assert.equal(parseAmount('5'), null);
    assert.equal(parseAmount(1_000_000_000_000), null);
  });

  it('formats with thousands separators', () => {
    assert.equal(formatAmount(250000), '250,000');
    assert.equal(formatAmount(null), '');
  });

  it('keeps digits only, stores them and removes the value when empty', () => {
    const values = fakeStorage();
    setAmount('250,000 ₪');
    assert.equal(storedAmount(), 250000);
    assert.equal(values.get(KEY), '250000');
    setAmount('abc');
    assert.equal(storedAmount(), null);
    assert.equal(values.has(KEY), false);
  });

  it('clears the stored amount', () => {
    fakeStorage();
    setAmount('5');
    clearAmount();
    assert.equal(storedAmount(), null);
  });

  it('ignores stored text, negative, decimal, string-number and broken JSON', () => {
    const values = fakeStorage();
    for (const raw of ['"text"', '-5', '1.5', '{broken', '"250"']) {
      values.set(KEY, raw);
      assert.equal(storedAmount(), null, raw);
    }
  });

  it('does not throw when storage throws', () => {
    fakeStorage(true);
    assert.equal(storedAmount(), null);
    assert.doesNotThrow(() => {
      setAmount('5');
    });
  });
});
