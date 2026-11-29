import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  readSearchState,
  writeSearchState,
  type KnownIds,
  type SearchState,
} from '../model/search-state.ts';

const known: KnownIds = { categoryIds: ['c1', 'c2'], unitIds: ['u1'] };
const full: SearchState = { q: 'חשמל ותאורה', cat: 'c1', unit: 'u1', all: true };

describe('writeSearchState', () => {
  it('writes set fields in order q, cat, unit, all with all=1', () => {
    assert.equal(
      writeSearchState(full),
      `?q=${encodeURIComponent('חשמל ותאורה').replace(/%20/g, '+')}&cat=c1&unit=u1&all=1`,
    );
  });

  it('writes only the fields that are set', () => {
    assert.equal(writeSearchState({ q: '', cat: 'c2', unit: '', all: false }), '?cat=c2');
    assert.equal(writeSearchState({ q: '', cat: '', unit: '', all: false }), '');
  });
});

describe('readSearchState', () => {
  it('reads the same state back', () => {
    assert.deepEqual(readSearchState('?q=חשמל&cat=c1&unit=u1&all=1', known), {
      q: 'חשמל',
      cat: 'c1',
      unit: 'u1',
      all: true,
    });
  });

  it('ignores unknown ids and keeps the other fields', () => {
    assert.deepEqual(readSearchState('?q=a&cat=zz&unit=u1', known), {
      q: 'a',
      cat: '',
      unit: 'u1',
      all: false,
    });
    assert.equal(readSearchState('?unit=nope&cat=c2', known).unit, '');
  });

  it('gives empty values for missing or empty params', () => {
    const empty = { q: '', cat: '', unit: '', all: false };
    assert.deepEqual(readSearchState('', known), empty);
    assert.deepEqual(readSearchState('?q=&cat=&unit=&all=', known), empty);
  });

  it('uses the first value of a repeated param', () => {
    const state = readSearchState('?q=a&q=b&cat=c2&cat=c1', known);
    assert.equal(state.q, 'a');
    assert.equal(state.cat, 'c2');
  });

  it('treats all as true only for 1', () => {
    assert.equal(readSearchState('?all=true', known).all, false);
  });

  it('round-trips a state', () => {
    assert.deepEqual(readSearchState(writeSearchState(full), known), full);
    const partial = { q: 'a&b=c', cat: '', unit: 'u1', all: false };
    assert.deepEqual(readSearchState(writeSearchState(partial), known), partial);
  });
});
