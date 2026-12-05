// The engagement request proposal, checked by hand to the same shape as the api create route's
// createSchema (a test keeps the two in step): the assistant code has no npm dependencies, so
// the eval scripts run it with plain node. Nothing is written here; the site sends it as the
// user after the click on "אישור".
import type { Covers } from './coverage.ts';
import type { ToolDefinition } from './tools.ts';

/** The call the site makes after the user's click. */
export const ENGAGEMENT_COVERS: Covers = {
  propose_engagement_request: { rpc: [], api: ['engagements/create'] },
};

export const PROPOSE_ENGAGEMENT = 'propose_engagement_request';

export const ENGAGEMENT_TOOL: ToolDefinition = {
  name: PROPOSE_ENGAGEMENT,
  description:
    'Proposes creating an engagement request. Creates nothing: the user reviews and confirms ' +
    'it on a card. Take the unit id from the context the user gives.',
  input_schema: {
    type: 'object',
    properties: {
      unitId: { type: 'string' },
      subject: { type: 'string', maxLength: 1000 },
      estimatedValue: { type: 'number' },
      valueIncludesVat: { type: 'boolean' },
      requestedExemption: { type: ['string', 'null'], maxLength: 20 },
    },
    required: ['unitId', 'subject', 'estimatedValue', 'valueIncludesVat', 'requestedExemption'],
  },
};

export interface EngagementProposal {
  readonly action: 'engagement_request';
  readonly params: {
    readonly unitId: string;
    readonly subject: string;
    readonly estimatedValue: number;
    readonly valueIncludesVat: boolean;
    readonly requestedExemption: string | null;
  };
  readonly summary: string;
}

type Params = EngagementProposal['params'];

const KEYS = ['unitId', 'subject', 'estimatedValue', 'valueIncludesVat', 'requestedExemption'];
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isValue = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value <= 1e12;

const isExemption = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && value.length <= 20);

/** The params when the input has exactly createSchema's keys and shapes, or null. */
export function readEngagement(input: unknown): Params | null {
  if (!isRecord(input) || Object.keys(input).some((key) => !KEYS.includes(key))) return null;
  const { unitId, subject, estimatedValue, valueIncludesVat, requestedExemption } = input;
  if (typeof unitId !== 'string' || !GUID.test(unitId)) return null;
  if (typeof subject !== 'string' || subject.length > 1000) return null;
  if (!isValue(estimatedValue) || typeof valueIncludesVat !== 'boolean') return null;
  if (!isExemption(requestedExemption)) return null;
  return { unitId, subject, estimatedValue, valueIncludesVat, requestedExemption };
}

/** The proposal for input the create route accepts, or null. */
export function engagementProposal(input: unknown): EngagementProposal | null {
  const params = readEngagement(input);
  if (!params) return null;
  const vat = params.valueIncludesVat ? 'כולל מע"מ' : 'לא כולל מע"מ';
  const value = params.estimatedValue.toLocaleString('en-US');
  return {
    action: 'engagement_request',
    params,
    summary: `יצירת בקשת התקשרות: ${params.subject}. שווי משוער ${value} ש"ח, ${vat}.`,
  };
}
