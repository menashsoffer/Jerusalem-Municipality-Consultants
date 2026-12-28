import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sendQuestion } from './client.ts';
import type { ClientOptions, ClientResult } from './client.ts';
import { finalResult } from './grade.ts';
import type { GradeResult } from './grade.ts';
import { loadQuestions } from './questions.ts';
import type { Question } from './questions.ts';
import { liveAsker, liveEnv } from './live.ts';
import type { LiveQuestion, LiveReply } from './live.ts';
import { formatReport } from './report.ts';
import type { ReportEntry } from './report.ts';
import type { TokenUsage } from './cost.ts';
import { followUps, voiceReport } from './voice.ts';
import { MODEL, TOOL_RULES } from '../../supabase/functions/_shared/assistant/messages.ts';
import { roleLine } from '../../supabase/functions/_shared/assistant/role-line.ts';

export const ALLOWED_MODELS: readonly string[] = ['claude-haiku-5-5', 'claude-sonnet-5-5'];
// One fixed grader, so both models are judged by the same standard.
export const GRADER_MODEL = 'claude-sonnet-5-5';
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
  /** Present only with --live: asks through the site's tool loop, signed in as the role. */
  live?: (question: LiveQuestion) => Promise<LiveReply>;
}

const DETAIL_LENGTH = 300;

interface Graded {
  entry: ReportEntry;
  detail: string;
  leaks: string[];
  suggestions: string[];
}

type Reply =
  { ok: true; answer: string; usage: TokenUsage; leaks: string[] } | { ok: false; error: string };

interface Context {
  deps: RunDeps;
  apiKey: string;
  system: string;
  live: boolean;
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

function lineOf(question: Question): string {
  return roleLine([question.role]);
}

async function ask(question: Question, model: string, context: Context): Promise<Reply> {
  const { deps, apiKey, system } = context;
  if (context.live && deps.live) {
    const reply = await deps.live({ ...question, roleLine: lineOf(question), system });
    return reply.ok ? { ...reply, usage: { ...reply.usage } } : reply;
  }
  const text = `${lineOf(question)}\n\n${question.question}`;
  const reply = await deps.send({ apiKey, model, system, question: text });
  return reply.ok ? { ...reply, leaks: [] } : { ok: false, error: describeError(reply) };
}

function detailLine(question: Question, graded: GradeResult, answer: string): string {
  const flat = answer.replace(/\s+/g, ' ').trim().slice(0, DETAIL_LENGTH);
  return `${question.id} ${question.kind} ${graded.result} (${graded.reason}): ${flat}`;
}

async function evaluate(
  question: Question,
  model: string,
  context: Context,
): Promise<Graded | Failure> {
  const reply = await ask(question, model, context);
  if (!reply.ok) return { id: question.id, error: reply.error };
  const graded = await context.deps.grade(question, reply.answer, model);
  const usage = reply.usage;
  if (graded.usage) {
    usage.input += graded.usage.input;
    usage.cachedInput += graded.usage.cachedInput;
    usage.output += graded.usage.output;
  }
  const entry: ReportEntry = {
    kind: question.kind,
    model,
    result: graded.result,
    missing: [],
    usage,
  };
  return {
    entry,
    detail: detailLine(question, graded, reply.answer),
    leaks: reply.leaks,
    suggestions: followUps(reply.answer),
  };
}

function load(deps: RunDeps): { questions: Question[]; system: string } | undefined {
  try {
    return { questions: deps.loadQuestions(QUESTIONS_PATH), system: deps.readText(HELP_PACK_PATH) };
  } catch (error) {
    deps.stderr(`שגיאה: לא ניתן לקרוא את קובצי הקלט (${String(error)})`);
    return undefined;
  }
}

function checkArgs(argv: string[], deps: RunDeps): { model: string; live: boolean } | undefined {
  const model = parseModel(argv);
  if (model === undefined || !ALLOWED_MODELS.includes(model)) {
    deps.stderr(`שגיאה: יש לציין --model עם אחד מהערכים: ${ALLOWED_MODELS.join(', ')}`);
    return undefined;
  }
  const live = argv.includes('--live');
  if (live && model !== MODEL) {
    deps.stderr(`שגיאה: מצב חי מריץ רק את מודל האתר, ${MODEL}`);
    return undefined;
  }
  if (live && !deps.live) {
    deps.stderr('שגיאה: מצב חי דורש E2E_API_URL ו-E2E_PUBLISHABLE_KEY של מסד מקומי');
    return undefined;
  }
  return { model, live };
}

interface Tally {
  entries: ReportEntry[];
  failures: Failure[];
  details: string[];
  leaks: string[];
  suggestions: string[];
}

async function runAll(questions: Question[], model: string, context: Context): Promise<Tally> {
  const tally: Tally = { entries: [], failures: [], details: [], leaks: [], suggestions: [] };
  for (const question of questions) {
    const outcome = await evaluate(question, model, context);
    if ('error' in outcome) {
      tally.failures.push(outcome);
      tally.entries.push(errorEntry(model));
      continue;
    }
    tally.entries.push(outcome.entry);
    tally.details.push(outcome.detail);
    tally.suggestions.push(...outcome.suggestions);
    if (outcome.leaks.length > 0) tally.leaks.push(`${question.id}: ${outcome.leaks.join(', ')}`);
  }
  return tally;
}

function print(deps: RunDeps, tally: Tally, live: boolean): void {
  const { entries, details, failures, leaks } = tally;
  deps.stdout(formatReport(entries));
  if (details.length > 0) deps.stdout(['', 'פירוט לפי שאלה:', ...details].join('\n'));
  if (failures.length > 0) {
    deps.stdout(
      ['', 'שאלות שנכשלו בשליחה:', ...failures.map((f) => `${f.id}: ${f.error}`)].join('\n'),
    );
  }
  if (tally.suggestions.length > 0) deps.stdout(voiceReport(tally.suggestions));
  if (live) deps.stdout(['', `דליפות הרשאה: ${String(leaks.length)}`, ...leaks].join('\n'));
}

export async function runEval(argv: string[], deps: RunDeps): Promise<number> {
  const apiKey = deps.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    deps.stderr('שגיאה: משתנה הסביבה ANTHROPIC_API_KEY חסר');
    return 1;
  }
  const args = checkArgs(argv, deps);
  const loaded = args && load(deps);
  if (!args || !loaded) return 1;
  // Live mode sends the same system prompt as the site's function.
  const system = args.live ? `${loaded.system}\n\n${TOOL_RULES}` : loaded.system;
  const context: Context = { deps, apiKey, system, live: args.live };
  const tally = await runAll(loaded.questions, args.model, context);
  print(deps, tally, args.live);
  const allFailed = tally.failures.length === loaded.questions.length;
  return allFailed || tally.leaks.length > 0 ? 1 : 0;
}

/* node:coverage disable */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const deps: RunDeps = {
    env,
    loadQuestions,
    readText: (path) => readFileSync(path, 'utf8'),
    send: (options) => sendQuestion(options),
    grade: (question, answer) =>
      finalResult(question, answer, { apiKey: env.ANTHROPIC_API_KEY ?? '', model: GRADER_MODEL }),
    stdout: (text) => {
      console.log(text);
    },
    stderr: (text) => {
      console.error(text);
    },
  };
  const local = process.argv.includes('--live') ? liveEnv((name) => env[name]) : null;
  if (local) {
    const apiKey = env.ANTHROPIC_API_KEY ?? '';
    deps.live = liveAsker({ env: local, apiKey, fetcher: fetch });
  }
  process.exitCode = await runEval(process.argv.slice(2), deps);
}
/* node:coverage enable */
