// The engagement request proposal: checked with the same schema the api create route uses.
// Nothing is written here; the site sends it as the user after the click on "אישור".
import { createSchema } from '../../api/domains/engagements/schemas.ts';
import type { ToolDefinition } from './tools.ts';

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

/** The proposal for input the create schema accepts, or null. */
export function engagementProposal(input: unknown): EngagementProposal | null {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return null;
  const params = parsed.data;
  const vat = params.valueIncludesVat ? 'כולל מע"מ' : 'לא כולל מע"מ';
  const value = params.estimatedValue.toLocaleString('en-US');
  return {
    action: 'engagement_request',
    params,
    summary: `יצירת בקשת התקשרות: ${params.subject}. שווי משוער ${value} ש"ח, ${vat}.`,
  };
}
