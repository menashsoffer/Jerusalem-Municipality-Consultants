import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { findInFiles, findInText, formatList } from '../shortcut-debt.ts';

describe('shortcut debt list', () => {
  it('finds shortcut comments in TypeScript, SQL and Python', () => {
    const text = [
      'const a = 1;',
      '  // shortcut: loads all rows, page when over 5,000',
      '-- Shortcut: no index, add one when the table passes 100k rows',
      '# shortcut: reads the whole file, stream it for files over 50 MB',
      '/* shortcut: one retry only, back off if errors repeat */',
    ].join('\n');
    assert.deepEqual(findInText('x', text), [
      { file: 'x', line: 2, note: 'loads all rows, page when over 5,000' },
      { file: 'x', line: 3, note: 'no index, add one when the table passes 100k rows' },
      { file: 'x', line: 4, note: 'reads the whole file, stream it for files over 50 MB' },
      { file: 'x', line: 5, note: 'one retry only, back off if errors repeat' },
    ]);
  });
  it('ignores the word inside code or prose', () => {
    const text = "const s = '// shortcut: not a comment';\n// a keyboard shortcut: ctrl+k";
    assert.deepEqual(findInText('y', text), []);
  });
  it('reads files and prints a counted list', () => {
    const root = mkdtempSync(join(tmpdir(), 'shortcut-'));
    writeFileSync(join(root, 'a.ts'), 'x\n// shortcut: limit, upgrade later');
    const found = findInFiles(root, ['a.ts']);
    assert.equal(formatList(found), 'a.ts:2  limit, upgrade later\n1 shortcut(s)');
    assert.equal(formatList([]), '0 shortcut(s)');
  });
});
