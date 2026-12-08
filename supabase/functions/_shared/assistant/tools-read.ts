import type { Covers } from './coverage.ts';
import type { ToolDefinition } from './tools.ts';

/** The server calls each read tool makes (api routes, as the caller). */
export const READ_COVERS: Covers = {
  admin_overview: { rpc: [], api: ['overview/admin'] },
  last_approaches: { rpc: [], api: ['approaches/last'] },
  load_control: { rpc: [], api: ['admin-queues/load-control'] },
  addresses_to_check: { rpc: [], api: ['admin-queues/addresses'] },
  // Reads the identifier_candidates table directly (RLS), with no rpc or api route.
  pending_identifier_candidates: { rpc: [], api: [] },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const MAX_IDS = 20;
const REFUSAL = 'May be refused for roles without access.';

export interface ReadRequest {
  readonly path: string;
  readonly body: unknown;
  readonly method?: 'GET';
  /** A route of the api function; otherwise a PostgREST path. */
  readonly api?: true;
}

/** The api GET route of each read tool without input. */
const API_GETS: Readonly<Record<string, string>> = {
  admin_overview: 'overview/admin',
  load_control: 'admin-queues/load-control',
  addresses_to_check: 'admin-queues/addresses',
};

export const PENDING_TOOL = 'pending_identifier_candidates';
const PENDING_QUERY =
  'identifier_candidates?select=id,supplier_id,scheme,value,supplier:suppliers(display_name)' +
  '&status=eq.pending' +
  '&order=found_at.desc&limit=20';

function planPending(input: Record<string, unknown>): ReadRequest | null {
  const id = input.supplier_id;
  if (id === undefined) return { path: PENDING_QUERY, body: null, method: 'GET' };
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  return { path: `${PENDING_QUERY}&supplier_id=eq.${id}`, body: null, method: 'GET' };
}

const EMPTY = { type: 'object', properties: {} };

export const TOOLS_READ: readonly ToolDefinition[] = [
  {
    name: 'admin_overview',
    description: `Returns the admin overview numbers. ${REFUSAL}`,
    input_schema: EMPTY,
  },
  {
    name: 'last_approaches',
    description: `Returns the last approach per supplier, for 1 to 20 supplier ids. ${REFUSAL}`,
    input_schema: {
      type: 'object',
      properties: {
        supplier_ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: MAX_IDS },
      },
      required: ['supplier_ids'],
    },
  },
  {
    name: 'load_control',
    description: `Returns the data load status: jobs, imports, registry reviews. ${REFUSAL}`,
    input_schema: EMPTY,
  },
  {
    name: 'addresses_to_check',
    description: `Returns the supplier addresses that need checking. ${REFUSAL}`,
    input_schema: EMPTY,
  },
  {
    name: PENDING_TOOL,
    description:
      'Returns up to 20 pending supplier identifier candidates {candidate_id, supplier_id, ' +
      'supplier_name, scheme, value}, newest first, optionally for one supplier_id. Name the ' +
      `supplier by supplier_name, not by its id. ${REFUSAL}`,
    input_schema: { type: 'object', properties: { supplier_id: { type: 'string' } } },
  },
];

function validIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_IDS) return null;
  const ids = value as unknown[];
  return ids.every((id) => typeof id === 'string' && UUID.test(id)) ? (ids as string[]) : null;
}

/** The request for a read tool, or null for another tool or invalid input. */
export function planRead(name: string, input: Record<string, unknown>): ReadRequest | null {
  const get = API_GETS[name];
  if (get !== undefined) return { path: get, body: null, method: 'GET', api: true };
  if (name === PENDING_TOOL) return planPending(input);
  if (name !== 'last_approaches') return null;
  const ids = validIds(input.supplier_ids);
  return ids ? { path: 'approaches/last', body: { suppliers: ids }, api: true } : null;
}
