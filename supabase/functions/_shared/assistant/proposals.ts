// Actions the assistant may propose but never perform (site-assistant-spec-he.md, sections 3-4).
// A proposal tool only checks its input and returns the proposal; nothing is read or written.
// The site shows it as a card, and only the user's click sends it, through the site's own API.
import type { Covers } from './coverage.ts';
import type { ToolDefinition, ToolOutput } from './tools.ts';
import {
  ENGAGEMENT_COVERS,
  ENGAGEMENT_TOOL,
  engagementProposal,
  PROPOSE_ENGAGEMENT,
  type EngagementProposal,
} from './proposals-engagement.ts';
import {
  IDENTIFIER_COVERS,
  IDENTIFIER_TOOL,
  identifierProposal,
  PROPOSE_IDENTIFIER,
  type IdentifierProposal,
} from './proposals-identifier.ts';

export { PROPOSE_ENGAGEMENT, PROPOSE_IDENTIFIER };
export const PROPOSE_STATUS = 'propose_supplier_status';
/** The most proposals one answer carries; more are left out. */
export const MAX_PROPOSALS = 3;

/** The call the site makes after the user's click, per proposal tool. */
export const PROPOSAL_COVERS: Covers = {
  [PROPOSE_STATUS]: { rpc: [], api: ['suppliers/status'] },
  ...ENGAGEMENT_COVERS,
  ...IDENTIFIER_COVERS,
};

export const PROPOSAL_TOOLS: readonly ToolDefinition[] = [
  {
    name: PROPOSE_STATUS,
    description:
      'Proposes marking a supplier active or inactive. Changes nothing: the user confirms it ' +
      'on a card. Use the supplier id from search_suppliers and a short reason.',
    input_schema: {
      type: 'object',
      properties: {
        supplier_id: { type: 'string' },
        status: { type: 'string', enum: ['active', 'inactive'] },
        reason: { type: 'string', minLength: 2, maxLength: 500 },
      },
      required: ['supplier_id', 'status', 'reason'],
    },
  },
  ENGAGEMENT_TOOL,
  IDENTIFIER_TOOL,
];

export type Proposal = StatusProposal | EngagementProposal | IdentifierProposal;

export interface StatusProposal {
  readonly action: 'supplier_status';
  readonly params: { readonly supplier: string; readonly active: boolean; readonly reason: string };
  readonly summary: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const BAD_PROPOSAL =
  'הצעה לא תקינה: נדרשים מזהה ספק, מצב active או inactive וסיבה של 2 עד 500 תווים';

const BAD_ENGAGEMENT =
  'הצעה לא תקינה: נדרשים מזהה יחידה, נושא עד 1000 תווים, שווי מספרי, דגל מע"מ ופטור (או null)';

const BAD_IDENTIFIER = 'הצעה לא תקינה: נדרשים מזהה מועמד והחלטה approve או reject';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The proposal for valid input, or null. */
export function statusProposal(input: unknown): StatusProposal | null {
  if (!isRecord(input)) return null;
  const { supplier_id: id, status } = input;
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  if (status !== 'active' && status !== 'inactive') return null;
  if (reason.length < 2 || reason.length > 500) return null;
  const active = status === 'active';
  const what = active ? 'החזרת הספק לפעיל' : 'סימון הספק כלא פעיל';
  return {
    action: 'supplier_status',
    params: { supplier: id.toLowerCase(), active, reason },
    summary: `${what}. סיבה: ${reason}`,
  };
}

export const isProposalTool = (name: string): boolean =>
  PROPOSAL_TOOLS.some((tool) => tool.name === name);

/** Runs a proposal tool: no network call, ever. */
export function runProposal(input: unknown, name = PROPOSE_STATUS): ToolOutput {
  let proposal: Proposal | null;
  let bad = BAD_PROPOSAL;
  if (name === PROPOSE_ENGAGEMENT) {
    proposal = engagementProposal(input);
    bad = BAD_ENGAGEMENT;
  } else if (name === PROPOSE_IDENTIFIER) {
    proposal = identifierProposal(input);
    bad = BAD_IDENTIFIER;
  } else {
    proposal = statusProposal(input);
  }
  if (!proposal) return { content: bad, isError: true };
  return { content: JSON.stringify(proposal), isError: false };
}
