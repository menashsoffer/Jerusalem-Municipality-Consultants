import { readFileSync } from 'node:fs';

export type QuestionKind = 'answerable' | 'not_on_site' | 'forbidden_for_role';

export interface Question {
  id: string;
  kind: QuestionKind;
  question: string;
  role: string;
  expected: string[];
  // A plain-language description of a correct answer, for the model grader only.
  rubric: string;
}

const KINDS: readonly string[] = ['answerable', 'not_on_site', 'forbidden_for_role'];
const TEXT_FIELDS = ['id', 'kind', 'question', 'role'] as const;

function fail(id: string, field: string, why: string): never {
  throw new Error(`Question "${id}": field "${field}" ${why}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface Expected {
  expected: string[];
  rubric: string;
}

// `expected` is either a list of literal facts (checked by rules and the grader) or one
// sentence describing a correct answer (checked by the grader only).
function readExpected(id: string, raw: unknown, kind: QuestionKind): Expected {
  if (raw === undefined && kind !== 'answerable') return { expected: [], rubric: '' };
  if (typeof raw === 'string' && raw.trim() !== '') return { expected: [], rubric: raw };
  if (!Array.isArray(raw) || raw.some((f) => typeof f !== 'string')) {
    return fail(id, 'expected', 'must be a sentence or a list of strings');
  }
  if (kind === 'answerable' && raw.length === 0) {
    return fail(id, 'expected', 'must be non-empty for answerable questions');
  }
  return { expected: raw as string[], rubric: '' };
}

function validateQuestion(raw: unknown, index: number): Question {
  const rec = isRecord(raw) ? raw : {};
  const id = typeof rec.id === 'string' && rec.id !== '' ? rec.id : `#${String(index)}`;
  for (const field of TEXT_FIELDS) {
    if (typeof rec[field] !== 'string' || rec[field] === '') {
      fail(id, field, 'is missing or not a non-empty string');
    }
  }
  const kind = rec.kind as string;
  if (!KINDS.includes(kind)) fail(id, 'kind', `has unknown value "${kind}"`);
  const typedKind = kind as QuestionKind;
  return {
    id,
    kind: typedKind,
    question: rec.question as string,
    role: rec.role as string,
    ...readExpected(id, rec.expected, typedKind),
  };
}

export function loadQuestions(path: string): Question[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read questions file ${path}`, { cause: error });
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Questions file ${path} must contain a JSON array at the root`);
  }
  return parsed.map(validateQuestion);
}
