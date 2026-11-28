import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { loadQuestions } from '../questions.ts';
import * as fx from './fixtures.ts';

const dir = mkdtempSync(join(tmpdir(), 'eval-q-'));
let counter = 0;

function write(content: unknown): string {
  const path = join(dir, `q${String(counter++)}.json`);
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
  return path;
}

describe('loadQuestions', () => {
  it('loads a valid file', () => {
    const list = loadQuestions(write(fx.validQuestions));
    assert.equal(list.length, 3);
    assert.deepEqual(list[1]?.expected, []);
  });

  it('names id and field for a missing field', () => {
    assert.throws(() => loadQuestions(write(fx.missingRole)), /bad2.*role/);
  });

  it('names the index and field when the id is missing', () => {
    assert.throws(() => loadQuestions(write(fx.missingId)), /#0.*id/);
  });

  it('rejects an unknown kind', () => {
    assert.throws(() => loadQuestions(write(fx.unknownKind)), /bad1.*kind/);
  });

  it('rejects answerable without expected', () => {
    assert.throws(() => loadQuestions(write(fx.noExpected)), /bad3.*expected/);
    assert.throws(() => loadQuestions(write(fx.emptyExpected)), /bad4.*expected/);
  });

  it('rejects a non-list expected', () => {
    assert.throws(() => loadQuestions(write(fx.badExpected)), /bad5.*expected/);
  });

  it('rejects a non-object item', () => {
    assert.throws(() => loadQuestions(write(fx.nonObjectItem)), /#0/);
  });

  it('rejects malformed JSON', () => {
    assert.throws(() => loadQuestions(write('{not json')), /Cannot read/);
  });

  it('rejects a non-array root', () => {
    assert.throws(() => loadQuestions(write({ a: 1 })), /array/);
  });
});
