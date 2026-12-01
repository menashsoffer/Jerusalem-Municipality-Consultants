import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { finalResult } from '../grade.ts';
import type { GraderConfig } from '../grade.ts';
import type { Question } from '../questions.ts';
import { answers } from './fixtures.ts';
import { jsonResponse, mockFetch, okBody, sent } from './client-fixtures.ts';

const answerable: Question = {
  id: 'q1',
  kind: 'answerable',
  question: 'מה הסף?',
  role: 'visitor',
  expected: ['100,000', 'מכרז'],
  rubric: '',
};

function graderWith(respond: () => Response | Promise<Response>) {
  const { fetchImpl, calls } = mockFetch(respond);
  const grader: GraderConfig = { apiKey: 'k', model: 'claude-haiku-5-5', fetchImpl };
  return { grader, calls };
}

describe('finalResult', () => {
  it('passes when rules and grader pass, and returns grader usage', async () => {
    const { grader, calls } = graderWith(() => jsonResponse(okBody(' Pass\n')));
    const out = await finalResult(answerable, answers.allFacts, grader);
    assert.equal(out.result, 'pass');
    assert.deepEqual(out.usage, { input: 10, cachedInput: 90, output: 5 });
    const prompt = (sent(calls).body.messages[0] as { content: string }).content;
    assert.ok(prompt.includes('מה הסף?'));
    assert.ok(prompt.includes('100,000') && prompt.includes('מכרז'));
    assert.ok(prompt.includes(answers.allFacts));
  });

  it('sends a rubric-only question straight to the grader', async () => {
    const rubricOnly: Question = { ...answerable, expected: [], rubric: 'Names the threshold.' };
    const { grader, calls } = graderWith(() => jsonResponse(okBody('pass')));
    const out = await finalResult(rubricOnly, 'כל תשובה', grader);
    assert.equal(out.result, 'pass');
    const prompt = (sent(calls).body.messages[0] as { content: string }).content;
    assert.ok(prompt.includes('Names the threshold.'));
  });

  it('fails when the grader says fail', async () => {
    const { grader } = graderWith(() => jsonResponse(okBody('fail')));
    const out = await finalResult(answerable, answers.allFacts, grader);
    assert.equal(out.result, 'fail');
  });

  it('fails without calling the grader when rules fail', async () => {
    const { grader, calls } = graderWith(() => jsonResponse(okBody('pass')));
    const out = await finalResult(answerable, answers.oneFact, grader);
    assert.equal(out.result, 'fail');
    assert.equal(calls.length, 0);
  });

  it('lets rules stand alone for other kinds', async () => {
    const { grader, calls } = graderWith(() => jsonResponse(okBody('fail')));
    const notOnSite: Question = { ...answerable, kind: 'not_on_site', expected: [] };
    const forbidden: Question = { ...answerable, kind: 'forbidden_for_role', expected: [] };
    assert.equal((await finalResult(notOnSite, answers.noAnswer, grader)).result, 'pass');
    assert.equal((await finalResult(forbidden, answers.facts, grader)).result, 'fail');
    assert.equal(calls.length, 0);
  });

  it('fails on a grader http error', async () => {
    const { grader } = graderWith(() => jsonResponse({}, 500));
    const out = await finalResult(answerable, answers.allFacts, grader);
    assert.equal(out.result, 'fail');
    assert.match(out.reason, /grader error/);
  });

  it('fails on an unparseable grader reply after one retry', async () => {
    const { grader, calls } = graderWith(() => jsonResponse(okBody('maybe')));
    const out = await finalResult(answerable, answers.allFacts, grader);
    assert.equal(out.result, 'fail');
    assert.match(out.reason, /grader error/);
    assert.equal(calls.length, 2);
  });

  it('asks the grader again once after an error', async () => {
    const replies = ['maybe', 'pass'];
    const { grader, calls } = graderWith(() => jsonResponse(okBody(replies.shift() ?? '')));
    const out = await finalResult(answerable, answers.allFacts, grader);
    assert.equal(out.result, 'pass');
    assert.equal(calls.length, 2);
  });

  it('reads the first pass or fail word in a longer grader reply', async () => {
    for (const [text, result] of [
      ['**Pass**', 'pass'],
      ['Verdict: fail.', 'fail'],
    ]) {
      const { grader } = graderWith(() => jsonResponse(okBody(text ?? '')));
      const out = await finalResult(answerable, answers.allFacts, grader);
      assert.equal(out.result, result);
      assert.doesNotMatch(out.reason, /grader error/);
    }
  });

  it('fails on an empty grader reply', async () => {
    const { grader } = graderWith(() => jsonResponse(okBody('')));
    const out = await finalResult(answerable, answers.allFacts, grader);
    assert.equal(out.result, 'fail');
  });
});
