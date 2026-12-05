import type { ServerEnv } from '../http/env.ts';
import { rest } from '../http/rest.ts';
import type { Covers } from './coverage.ts';
import { CUT_NOTE, RESULT_LIMIT } from './messages.ts';
import { PENDING_TOOL, planRead, TOOLS_READ } from './tools-read.ts';
import { shapeCandidates } from './pending-candidates.ts';
import { searchSuppliers } from './supplier-search.ts';
import { WAITING_TOOL, waitingItems } from './waiting.ts';
import { isProposalTool, PROPOSAL_TOOLS, runProposal } from './proposals.ts';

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

/** Server calls of the tools below; kept out of ToolDefinition, which goes to the model. */
export const BASE_COVERS: Covers = {
  search_suppliers: { rpc: ['catalog_snapshot'], api: [] },
  supplier_detail: { rpc: ['supplier_detail'], api: [] },
  home_overview: { rpc: ['home_overview'], api: [] },
};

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
  WAITING_TOOL,
  ...PROPOSAL_TOOLS,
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
  readonly method?: 'GET';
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
  if (!read) return null;
  return { ...read, shape: name === PENDING_TOOL ? shapeCandidates : (d) => d };
}

type Fetched = { ok: true; data: unknown } | { ok: false; out: ToolOutput };

async function fetchAs(
  request: { path: string; body: unknown; method?: 'GET' },
  ctx: ToolContext,
): Promise<Fetched> {
  const call = { ...request, as: { token: ctx.token } };
  const result = await rest(ctx.env, call, ctx.fetcher);
  if (result.status === 401 || result.status === 403 || isPermissionError(result.body)) {
    return { ok: false, out: fail(NO_DATA) };
  }
  if (result.status !== 200) return { ok: false, out: fail(FAILED) };
  return { ok: true, data: result.body };
}

/** Both overviews; admin_overview gives {} to roles without admin counters. */
async function runWaiting(ctx: ToolContext): Promise<ToolOutput> {
  const [home, admin] = await Promise.all([
    fetchAs({ path: 'rpc/home_overview', body: {} }, ctx),
    fetchAs({ path: 'rpc/admin_overview', body: {} }, ctx),
  ]);
  if (!home.ok) return home.out;
  if (!admin.ok) return admin.out;
  return { content: capped({ items: waitingItems(admin.data, home.data) }), isError: false };
}

/** Run one tool as the caller. Unknown tools and bad input never reach the database. */
export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutput> {
  if (isProposalTool(name)) return runProposal(input, name);
  if (name === WAITING_TOOL.name) return isRecord(input) ? runWaiting(ctx) : fail(BAD_INPUT);
  const request = plan(name, input);
  if (!request) return fail(BAD_INPUT);
  const fetched = await fetchAs(request, ctx);
  if (!fetched.ok) return fetched.out;
  return { content: capped(request.shape(fetched.data)), isError: false };
}
