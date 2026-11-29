import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sendQuestion } from './client.ts';
import type { ClientOptions, ClientResult } from './client.ts';
import { finalResult } from './grade.ts';
import type { GradeResult } from './grade.ts';
import { loadQuestions } from './questions.ts';
import type { Question } from './questions.ts';
import { formatReport } from './report.ts';
import type { ReportEntry } from './report.ts';

export const ALLOWED_MODELS: readonly string[] = ['claude-haiku-5-5', 'claude-sonnet-5-5'];
export const QUESTIONS_PATH = 'documentation/assistant/eval-questions.json';
export const HELP_PACK_PATH = 'documentation/assistant/help-pack-he.md';

export interface RunDeps {
  env: Record<string, string | undefined>;
  loadQuestions: (path: string) => Question[];
  readText: (path: string) => string;
  send: (options: ClientOptions) => Promise<ClientResult>;
  grade: (question: Question, answer: string, model: string) => Promise<GradeResult>;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

interface Failure {
  id: string;
  error: string;
}

function parseModel(argv: string[]): string | undefined {
  const index = argv.indexOf('--model');
  return index === -1 ? undefined : argv[index + 1];
}

function describeError(result: Extract<ClientResult, { ok: false }>): string {
  const { error } = result;
  if (error.kind !== 'http') return error.kind;
  const status = `http ${String(error.status)}`;
  return error.message === undefined ? status : `${status} ${error.message}`;
}

function errorEntry(model: string): ReportEntry {
  const usage = { input: 0, cachedInput: 0, output: 0 };
  return { kind: 'error', model, result: 'fail', missing: [], usage };
}

async function evaluate(
  question: Question,
  model: string,
  context: { deps: RunDeps; apiKey: string; system: string },
): Promise<ReportEntry | Failure> {
  const { deps, apiKey, system } = context;
  const reply = await deps.send({ apiKey, model, system, question: question.question });
  if (!reply.ok) return { id: question.id, error: describeError(reply) };
  const graded = await deps.grade(question, reply.answer, model);
  const usage = { ...reply.usage };
  if (graded.usage) {
    usage.input += graded.usage.input;
    usage.cachedInput += graded.usage.cachedInput;
    usage.output += graded.usage.output;
  }
  return { kind: question.kind, model, result: graded.result, missing: [], usage };
}

function load(deps: RunDeps): { questions: Question[]; system: string } | undefined {
  try {
    return { questions: deps.loadQuestions(QUESTIONS_PATH), system: deps.readText(HELP_PACK_PATH) };
  } catch (error) {
    deps.stderr(`שגיאה: לא ניתן לקרוא את קובצי הקלט (${String(error)})`);
    return undefined;
  }
}

export async function runEval(argv: string[], deps: RunDeps): Promise<number> {
  const apiKey = deps.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    deps.stderr('שגיאה: משתנה הסביבה ANTHROPIC_API_KEY חסר');
    return 1;
  }
  const model = parseModel(argv);
  if (model === undefined || !ALLOWED_MODELS.includes(model)) {
    deps.stderr(`שגיאה: יש לציין --model עם אחד מהערכים: ${ALLOWED_MODELS.join(', ')}`);
    return 1;
  }
  const loaded = load(deps);
  if (!loaded) return 1;
  const entries: ReportEntry[] = [];
  const failures: Failure[] = [];
  for (const question of loaded.questions) {
    const outcome = await evaluate(question, model, { deps, apiKey, system: loaded.system });
    if ('error' in outcome) {
      failures.push(outcome);
      entries.push(errorEntry(model));
    } else {
      entries.push(outcome);
    }
  }
  deps.stdout(formatReport(entries));
  if (failures.length > 0) {
    deps.stdout(
      ['', 'שאלות שנכשלו בשליחה:', ...failures.map((f) => `${f.id}: ${f.error}`)].join('\n'),
    );
  }
  return failures.length === loaded.questions.length ? 1 : 0;
}

/* node:coverage disable */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const deps: RunDeps = {
    env,
    loadQuestions,
    readText: (path) => readFileSync(path, 'utf8'),
    send: (options) => sendQuestion(options),
    grade: (question, answer, model) =>
      finalResult(question, answer, { apiKey: env.ANTHROPIC_API_KEY ?? '', model }),
    stdout: (text) => {
      console.log(text);
    },
    stderr: (text) => {
      console.error(text);
    },
  };
  process.exitCode = await runEval(process.argv.slice(2), deps);
}
/* node:coverage enable */
