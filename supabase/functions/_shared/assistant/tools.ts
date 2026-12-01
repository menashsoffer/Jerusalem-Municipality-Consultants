import type { ServerEnv } from '../http/env.ts';
import { rest } from '../http/rest.ts';
import { CUT_NOTE, RESULT_LIMIT } from './messages.ts';
import { planRead, TOOLS_READ } from './tools-read.ts';
import { searchSuppliers } from './supplier-search.ts';

export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly input_schema: Record<string, unknown>;
}

export interface ToolContext {
  readonly env: ServerEnv;
  readonly token: string;
  readonly fetcher: typeof fetch;
}

export interface ToolOutput {
  readonly content: string;
  readonly isError: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const NO_DATA = 'הנתונים אינם זמינים למשתמש הזה';
const FAILED = 'קריאת הנתונים נכשלה';
const BAD_INPUT = 'כלי לא מוכר או קלט לא תקין';

export const TOOLS: readonly ToolDefinition[] = [
  {
    name: 'search_suppliers',
    description:
      'Returns up to 10 suppliers {id, name, categories, registries, page} by name, or by ' +
      'company or nonprofit number (ח.פ. / ע.ר.), whole or partial, with or without dashes.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'supplier_detail',
    description: 'Returns the identifiers and audit trail of one supplier, by id.',
    input_schema: {
      type: 'object',
      properties: { supplier_id: { type: 'string' } },
      required: ['supplier_id'],
    },
  },
  {
    name: 'home_overview',
    description: 'Returns the home page overview numbers and popular searches.',
    input_schema: { type: 'object', properties: {} },
  },
  ...TOOLS_READ,
];

const fail = (content: string): ToolOutput => ({ content, isError: true });

/** Cap a JSON result at RESULT_LIMIT characters and mark the cut. */
export function capped(value: unknown): string {
  const text = JSON.stringify(value);
  return text.length <= RESULT_LIMIT ? text : text.slice(0, RESULT_LIMIT) + CUT_NOTE;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPermissionError(body: unknown): boolean {
  return isRecord(body) && body.code === '42501';
}

interface Request {
  readonly path: string;
  readonly body: unknown;
  readonly shape: (data: unknown) => unknown;
}

function plan(name: string, input: unknown): Request | null {
  if (!isRecord(input)) return null;
  if (name === 'home_overview') return { path: 'rpc/home_overview', body: {}, shape: (d) => d };
  if (name === 'search_suppliers' && typeof input.query === 'string') {
    const query = input.query;
    return { path: 'rpc/catalog_snapshot', body: {}, shape: (d) => searchSuppliers(d, query) };
  }
  const id = input.supplier_id;
  if (name === 'supplier_detail' && typeof id === 'string' && UUID.test(id)) {
    return { path: 'rpc/supplier_detail', body: { supplier_id: id }, shape: (d) => d };
  }
  const read = planRead(name, input);
  return read ? { ...read, shape: (d) => d } : null;
}

/** Run one tool as the caller. Unknown tools and bad input never reach the database. */
export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutput> {
  const request = plan(name, input);
  if (!request) return fail(BAD_INPUT);
  const call = { path: request.path, body: request.body, as: { token: ctx.token } };
  const result = await rest(ctx.env, call, ctx.fetcher);
  if (result.status === 401 || result.status === 403 || isPermissionError(result.body)) {
    return fail(NO_DATA);
  }
  if (result.status !== 200) return fail(FAILED);
  return { content: capped(request.shape(result.body)), isError: false };
}
