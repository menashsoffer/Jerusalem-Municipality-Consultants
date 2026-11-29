import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { HELP_PACK } from '../_shared/assistant/help-pack.ts';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('help pack module', () => {
  it('equals the markdown source', () => {
    assert.equal(HELP_PACK, read('../../../documentation/assistant/help-pack-he.md'));
  });

  it('is generated in the form the build script writes', async () => {
    const { render } = await import('../../../scripts/assistant/build-help-pack.ts');
    const source = read('../../../documentation/assistant/help-pack-he.md');
    assert.equal(read('../_shared/assistant/help-pack.ts'), render(source));
  });

  it('escapes backticks and template markers', async () => {
    const { render } = await import('../../../scripts/assistant/build-help-pack.ts');
    const expected = 'export const HELP_PACK = `a\\`b\\${c}\\\\d`;\n';
    assert.ok(render('a`b${c}\\d').endsWith(expected));
  });

  it('keeps the assistant function out of deployed.txt', () => {
    const lines = read('../deployed.txt')
      .split('\n')
      .map((line) => line.trim());
    assert.ok(!lines.includes('assistant'));
  });
});
