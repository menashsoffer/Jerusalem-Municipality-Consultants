// The identifier candidate decision proposal, checked by hand (no npm dependencies: the eval
// scripts run this code with plain node). Nothing is read or written here; the site shows the
// supplier and the identifier from its own data and sends the decision after the user's click.
import type { Covers } from './coverage.ts';
import type { ToolDefinition } from './tools.ts';

export const PROPOSE_IDENTIFIER = 'propose_identifier_decision';

/** The call the site makes after the user's click. */
export const IDENTIFIER_COVERS: Covers = {
  [PROPOSE_IDENTIFIER]: { rpc: [], api: ['admin-queues/identifier-candidates/decide'] },
};

export const IDENTIFIER_TOOL: ToolDefinition = {
  name: PROPOSE_IDENTIFIER,
  description:
    'Proposes approving or rejecting a pending supplier identifier candidate. Changes nothing: ' +
    'the user confirms it on a card that shows the supplier and the identifier. Candidates are ' +
    'only candidates until approved; a similar name is not proof of the same supplier.',
  input_schema: {
    type: 'object',
    properties: {
      candidate_id: { type: 'string' },
      decision: { type: 'string', enum: ['approve', 'reject'] },
    },
    required: ['candidate_id', 'decision'],
  },
};

export interface IdentifierProposal {
  readonly action: 'identifier_decision';
  readonly params: { readonly candidate: string; readonly accept: boolean };
  readonly summary: string;
}

const KEYS = ['candidate_id', 'decision'];
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The params when the input has exactly the two keys with valid values, or null. */
export function readIdentifier(input: unknown): IdentifierProposal['params'] | null {
  if (!isRecord(input) || Object.keys(input).some((key) => !KEYS.includes(key))) return null;
  const { candidate_id: id, decision } = input;
  if (typeof id !== 'string' || !GUID.test(id)) return null;
  if (decision !== 'approve' && decision !== 'reject') return null;
  return { candidate: id.toLowerCase(), accept: decision === 'approve' };
}

export function identifierProposal(input: unknown): IdentifierProposal | null {
  const params = readIdentifier(input);
  if (!params) return null;
  const summary = params.accept
    ? `אישור מועמד מזהה ${params.candidate}: המזהה ייקשר לספק.`
    : `דחיית מועמד מזהה ${params.candidate}: המזהה לא ייקשר לספק.`;
  return { action: 'identifier_decision', params, summary };
}
