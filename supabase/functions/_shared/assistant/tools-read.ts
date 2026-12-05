import type { Covers } from './coverage.ts';
import type { ToolDefinition } from './tools.ts';

/** The server calls each read tool makes (the rpc of the same name). */
export const READ_COVERS: Covers = {
  admin_overview: { rpc: ['admin_overview'], api: [] },
  last_approaches: { rpc: ['last_approaches'], api: [] },
  load_control: { rpc: ['load_control'], api: [] },
  addresses_to_check: { rpc: ['addresses_to_check'], api: [] },
  // Reads the identifier_candidates table directly through PostgREST, so no rpc or api route.
  pending_identifier_candidates: { rpc: [], api: [] },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const MAX_IDS = 20;
const REFUSAL = 'May be refused for roles without access.';

export interface ReadRequest {
  readonly path: string;
  readonly body: unknown;
  readonly method?: 'GET';
}

export const PENDING_TOOL = 'pending_identifier_candidates';
const PENDING_QUERY =
  'identifier_candidates?select=id,supplier_id,scheme,value&status=eq.pending' +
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
      `scheme, value}, newest first, optionally for one supplier_id. ${REFUSAL}`,
    input_schema: { type: 'object', properties: { supplier_id: { type: 'string' } } },
  },
];

function validIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_IDS) return null;
  const ids = value as unknown[];
  return ids.every((id) => typeof id === 'string' && UUID.test(id)) ? (ids as string[]) : null;
}

/** The RPC request for a read tool, or null for another tool or invalid input. */
export function planRead(name: string, input: Record<string, unknown>): ReadRequest | null {
  if (['admin_overview', 'load_control', 'addresses_to_check'].includes(name)) {
    return { path: `rpc/${name}`, body: {} };
  }
  if (name === PENDING_TOOL) return planPending(input);
  if (name !== 'last_approaches') return null;
  const ids = validIds(input.supplier_ids);
  return ids ? { path: 'rpc/last_approaches', body: { suppliers: ids } } : null;
}
