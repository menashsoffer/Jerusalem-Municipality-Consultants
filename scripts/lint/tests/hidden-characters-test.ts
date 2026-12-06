import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { findInRepository, findInText } from '../hidden-characters.ts';

describe('hidden characters in agent instructions', () => {
  it('reports zero-width and bidi control characters with their line', () => {
    const text = 'clean line\nhid\u200Bden\nflip \u202Etxt.exe\u2066x';
    assert.deepEqual(findInText('a.md', text), [
      { file: 'a.md', line: 2, code: 'U+200B' },
      { file: 'a.md', line: 3, code: 'U+202E' },
      { file: 'a.md', line: 3, code: 'U+2066' },
    ]);
  });
  it('lets ordinary Hebrew, English and emoji through', () => {
    assert.deepEqual(findInText('b.md', 'ספק חדש — new supplier ✅'), []);
  });
  it('allows the joiner inside an emoji sequence but not between letters', () => {
    assert.deepEqual(findInText('c.md', '\u{1F469}\u{1F3FD}\u200D\u{1F4BB} dev'), []);
    assert.deepEqual(findInText('c.md', 'a\u200Db'), [{ file: 'c.md', line: 1, code: 'U+200D' }]);
  });
  it('walks folders and single files', () => {
    const root = mkdtempSync(join(tmpdir(), 'hidden-'));
    mkdirSync(join(root, 'skills', 'x'), { recursive: true });
    writeFileSync(join(root, 'skills', 'x', 'SKILL.md'), 'ok\n\uFEFFbad');
    writeFileSync(join(root, 'AGENTS.md'), 'ok');
    assert.deepEqual(findInRepository(root, ['AGENTS.md', 'skills']), [
      { file: join('skills', 'x', 'SKILL.md'), line: 2, code: 'U+FEFF' },
    ]);
  });
  it('finds none in the files agents read in this repository', () => {
    assert.deepEqual(findInRepository(process.cwd()), []);
  });
});
