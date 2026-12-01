import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { roleLine } from '../_shared/assistant/role-line.ts';

describe('roleLine', () => {
  it('names one role', () => {
    assert.equal(roleLine(['admin']), 'תפקיד המשתמש: מנהל מערכת (admin)');
  });

  it('joins several roles once each, ordered by slug', () => {
    assert.equal(
      roleLine(['unit_manager', 'editor', 'unit_manager']),
      'תפקיד המשתמש: עורך (editor), מנהל יחידה (unit_manager)',
    );
  });

  it('shows an unknown slug bare', () => {
    assert.equal(roleLine(['x']), 'תפקיד המשתמש: x');
  });

  it('gives an empty line for no roles', () => {
    assert.equal(roleLine([]), 'תפקיד המשתמש: ');
  });
});
