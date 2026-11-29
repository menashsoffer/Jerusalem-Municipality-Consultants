import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { costOf } from '../cost.ts';

describe('costOf', () => {
  it('prices haiku at 0.10 input and 0.50 output per million', () => {
    const usage = { input: 1_000_000, cachedInput: 0, output: 1_000_000 };
    assert.equal(costOf('claude-haiku-5-5', usage), 0.6);
  });

  it('prices sonnet at 2 input and 10 output per million', () => {
    const usage = { input: 1_000_000, cachedInput: 0, output: 1_000_000 };
    assert.equal(costOf('claude-sonnet-5-5', usage), 12);
  });

  it('charges cached input at the input rate', () => {
    const usage = { input: 0, cachedInput: 1_000_000, output: 0 };
    assert.equal(costOf('claude-sonnet-5-5', usage), 2);
    assert.equal(costOf('claude-haiku-5-5', usage), 0.1);
  });

  it('returns zero for zero tokens', () => {
    assert.equal(costOf('claude-haiku-5-5', { input: 0, cachedInput: 0, output: 0 }), 0);
  });

  it('throws on an unknown model id', () => {
    const usage = { input: 1, cachedInput: 0, output: 1 };
    assert.throws(() => costOf('claude-opus-5-5', usage), /claude-opus-5-5/);
    assert.throws(() => costOf('', usage), Error);
    assert.throws(() => costOf('toString', usage), Error);
  });
});
