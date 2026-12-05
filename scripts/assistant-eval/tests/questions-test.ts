import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { loadQuestions } from '../questions.ts';
import * as fx from './fixtures.ts';
import { TOOLS } from '../../../supabase/functions/_shared/assistant/tools.ts';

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

  it('reads a one-sentence expected as a grader rubric', () => {
    const rubric = [
      { id: 'r1', kind: 'answerable', question: 'x', role: 'v', expected: 'Explains X.' },
    ];
    const [question] = loadQuestions(write(rubric));
    assert.ok(question);
    assert.deepEqual(question.expected, []);
    assert.equal(question.rubric, 'Explains X.');
  });

  it('loads the real evaluation set', () => {
    const list = loadQuestions('documentation/assistant/eval-questions.json');
    assert.equal(list.length, 48);
  });

  it('names only real tools as sources of the real set', () => {
    const path = 'documentation/assistant/eval-questions.json';
    const raw = JSON.parse(readFileSync(path, 'utf8')) as { id: string; source: string }[];
    const known = new Set(['help-pack', 'none', ...TOOLS.map((t) => t.name)]);
    assert.deepEqual(
      raw.filter((q) => !known.has(q.source)).map((q) => q.id),
      [],
    );
  });

  it('rejects an expected that is neither a sentence nor a list', () => {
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
