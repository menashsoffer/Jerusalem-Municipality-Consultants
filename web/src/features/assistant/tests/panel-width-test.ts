// The side panel's width: a readable chat, a usable page beside it, and a remembered choice.
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  clampWidth,
  DEFAULT_WIDTH,
  maxWidth,
  MIN_PAGE,
  MIN_WIDTH,
  readWidth,
  saveWidth,
  STEP,
  widthFromKey,
} from '../model/panel-width.ts';

const VIEWPORT = 1400;

describe('panel width', () => {
  it('keeps the chat readable and leaves room for the page', () => {
    assert.equal(clampWidth(10, VIEWPORT), MIN_WIDTH);
    assert.equal(clampWidth(5000, VIEWPORT), VIEWPORT - MIN_PAGE);
    assert.equal(clampWidth(500.4, VIEWPORT), 500);
    assert.equal(maxWidth(100), MIN_WIDTH);
  });

  it('moves with the arrow keys, Home and End, and ignores other keys', () => {
    assert.equal(widthFromKey('ArrowRight', 500, VIEWPORT), 500 + STEP);
    assert.equal(widthFromKey('ArrowLeft', 500, VIEWPORT), 500 - STEP);
    assert.equal(widthFromKey('Home', 500, VIEWPORT), MIN_WIDTH);
    assert.equal(widthFromKey('End', 500, VIEWPORT), maxWidth(VIEWPORT));
    assert.equal(widthFromKey('a', 500, VIEWPORT), null);
  });

  it('remembers the width, and starts at the default without one', () => {
    const kept = new Map<string, string>();
    const store = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    assert.equal(readWidth(store, VIEWPORT), DEFAULT_WIDTH);
    saveWidth(store, 600);
    assert.equal(readWidth(store, VIEWPORT), 600);
    assert.equal(readWidth(null, VIEWPORT), DEFAULT_WIDTH);
  });

  it('does not fail when the browser refuses to store', () => {
    const full = {
      setItem: () => {
        throw new Error('full');
      },
    };
    assert.doesNotThrow(() => {
      saveWidth(full, 600);
    });
  });
});
