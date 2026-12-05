// An action "מנש" proposed (supabase/functions/_shared/assistant/proposals.ts). The bot never
// runs it: the chat shows it as a card and only the user's click sends it through the site API.
// Checked by hand, not with zod: the chat is on the first screen and zod would weigh it down.

export interface StatusProposal {
  action: 'supplier_status';
  params: { supplier: string; active: boolean; reason: string };
  summary: string;
}

export interface EngagementParams {
  unitId: string;
  subject: string;
  estimatedValue: number;
  valueIncludesVat: boolean;
  requestedExemption: string | null;
}

export interface EngagementProposal {
  action: 'engagement_request';
  params: EngagementParams;
  summary: string;
}

export interface IdentifierProposal {
  action: 'identifier_decision';
  params: { candidate: string; accept: boolean };
  summary: string;
}

export type Proposal = StatusProposal | EngagementProposal | IdentifierProposal;

// Any 8-4-4-4-12 hex id, as the function checks it; seed ids are not version-4 uuids.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const text = (value: unknown, min: number, max: number): value is string =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max;

function readStatus(value: unknown): StatusProposal['params'] | null {
  const params = record(value);
  if (!params) return null;
  const { supplier, active, reason } = params;
  if (typeof supplier !== 'string' || !ID.test(supplier)) return null;
  if (typeof active !== 'boolean' || !text(reason, 2, 500)) return null;
  return { supplier, active, reason: reason.trim() };
}

const validValue = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value <= 1e12;

function readEngagement(value: unknown): EngagementParams | null {
  const params = record(value);
  if (!params) return null;
  const { unitId, subject, estimatedValue, valueIncludesVat, requestedExemption } = params;
  if (typeof unitId !== 'string' || !ID.test(unitId)) return null;
  if (typeof subject !== 'string' || subject.length > 1000) return null;
  if (!validValue(estimatedValue) || typeof valueIncludesVat !== 'boolean') return null;
  if (requestedExemption !== null && !text(requestedExemption, 0, 20)) return null;
  return { unitId, subject, estimatedValue, valueIncludesVat, requestedExemption };
}

function readIdentifier(value: unknown): IdentifierProposal['params'] | null {
  const params = record(value);
  if (!params) return null;
  const { candidate, accept } = params;
  if (typeof candidate !== 'string' || !ID.test(candidate)) return null;
  return typeof accept === 'boolean' ? { candidate, accept } : null;
}

// An engagement summary holds the whole subject (up to 1000 characters) plus the value text.
const SUMMARY_MAX = 1200;

function readOne(value: unknown): Proposal | null {
  const item = record(value);
  if (!item || !text(item.summary, 1, SUMMARY_MAX)) return null;
  if (item.action === 'supplier_status') {
    const params = readStatus(item.params);
    return params ? { action: 'supplier_status', params, summary: item.summary } : null;
  }
  if (item.action === 'engagement_request') {
    const params = readEngagement(item.params);
    return params ? { action: 'engagement_request', params, summary: item.summary } : null;
  }
  if (item.action === 'identifier_decision') {
    const params = readIdentifier(item.params);
    return params ? { action: 'identifier_decision', params, summary: item.summary } : null;
  }
  return null;
}

/** The well-formed proposals in a reply; anything else is dropped, never run. */
export function readProposals(value: unknown): Proposal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const proposal = readOne(item);
    return proposal ? [proposal] : [];
  });
}
