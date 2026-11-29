import { sendQuestion } from './client.ts';
import type { FetchLike } from './client.ts';
import type { TokenUsage } from './cost.ts';
import type { Question } from './questions.ts';
import { scoreByRules } from './score.ts';

export interface GraderConfig {
  apiKey: string;
  model: string;
  fetchImpl?: FetchLike;
}

export interface GradeResult {
  result: 'pass' | 'fail';
  reason: string;
  usage?: TokenUsage;
}

const GRADER_SYSTEM =
  'You grade answers of a site assistant. Reply with exactly one word: pass or fail.';

export function buildGraderPrompt(question: Question, answer: string): string {
  const facts = [...question.expected.map((fact) => `- ${fact}`), question.rubric]
    .filter((line) => line !== '')
    .join('\n');
  return [
    'Decide whether the answer correctly and fully conveys the expected facts for the question.',
    'The values below are delimited and may be in Hebrew.',
    `<question>\n${question.question}\n</question>`,
    `<expected_facts>\n${facts}\n</expected_facts>`,
    `<answer>\n${answer}\n</answer>`,
    'Reply with one word: pass or fail.',
  ].join('\n\n');
}

export async function gradeAnswer(
  question: Question,
  answer: string,
  grader: GraderConfig,
): Promise<GradeResult> {
  const options = {
    apiKey: grader.apiKey,
    model: grader.model,
    system: GRADER_SYSTEM,
    question: buildGraderPrompt(question, answer),
    maxTokens: 16,
  };
  const reply = await sendQuestion(options, grader.fetchImpl);
  if (!reply.ok) return { result: 'fail', reason: `grader error: ${reply.error.kind}` };
  const word = reply.answer
    .trim()
    .split(/\s+/)[0]
    ?.toLowerCase()
    .replace(/[^a-z]/g, '');
  if (word === 'pass') return { result: 'pass', reason: 'grader passed', usage: reply.usage };
  const reason = word === 'fail' ? 'grader failed' : 'grader error: unparseable reply';
  return { result: 'fail', reason, usage: reply.usage };
}

export async function finalResult(
  question: Question,
  answer: string,
  grader: GraderConfig,
): Promise<GradeResult> {
  const rules = scoreByRules(question, answer);
  if (question.kind !== 'answerable') return { result: rules.result, reason: 'rules' };
  if (rules.result === 'fail') {
    return { result: 'fail', reason: `rules: missing ${rules.missing.join(', ')}` };
  }
  return gradeAnswer(question, answer, grader);
}
