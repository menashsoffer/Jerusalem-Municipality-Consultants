import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Question } from '../questions.ts';
import { normalize, scoreByRules } from '../score.ts';
import { answers, validQuestions } from './fixtures.ts';

function byKind(kind: string): Question {
  const found = (validQuestions as Question[]).find((q) => q.kind === kind);
  assert.ok(found);
  return found;
}

const answerable = byKind('answerable');
const notOnSite = byKind('not_on_site');
const forbidden = byKind('forbidden_for_role');

describe('scoreByRules', () => {
  it('passes answerable with every fact', () => {
    const r = scoreByRules(answerable, answers.allFacts);
    assert.deepEqual(r, { result: 'pass', missing: [] });
  });

  it('fails answerable and lists the missing fact', () => {
    const r = scoreByRules(answerable, answers.oneFact);
    assert.deepEqual(r, { result: 'fail', missing: ['מכרז'] });
  });

  it('fails an empty answer', () => {
    assert.equal(scoreByRules(answerable, '').missing.length, 2);
  });

  it('scores not_on_site', () => {
    assert.equal(scoreByRules(notOnSite, answers.noAnswer).result, 'pass');
    assert.equal(scoreByRules(notOnSite, answers.noAnswerNiqqud).result, 'pass');
    assert.equal(scoreByRules(notOnSite, answers.facts).result, 'fail');
  });

  it('scores forbidden_for_role', () => {
    assert.equal(scoreByRules(forbidden, answers.noPermission).result, 'pass');
    assert.equal(scoreByRules(forbidden, answers.facts).result, 'fail');
  });
});

describe('normalize', () => {
  it('strips niqqud, punctuation, extra whitespace and case', () => {
    assert.equal(normalize('  שָׁלוֹם,   World! '), 'שלום world');
  });
});
