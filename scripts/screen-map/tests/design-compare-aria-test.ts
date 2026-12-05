import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { controls } from '../aria.ts';

describe('mockup snapshot through controls()', () => {
  it('yields the heading, link, textbox and button', () => {
    const text = readFileSync(new URL('./fixtures/mockup.aria.yml', import.meta.url), 'utf8');
    assert.deepEqual(controls(text), [
      { role: 'heading', name: 'איתור ספקים', level: 1 },
      { role: 'link', name: 'בית', url: '#/' },
      { role: 'textbox', name: 'חיפוש' },
      { role: 'button', name: 'חפש' },
    ]);
  });
});
