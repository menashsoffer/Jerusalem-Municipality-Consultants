import { z } from 'zod';

// Shapes only. The note rules stay in SQL (decision_note and the category request trigger),
// so the site gets the same `invalid:<key>` answers as before.

const id = z.guid();
const note = z.string().max(4000).nullable().optional();

export const identifierDecisionSchema = z.object({ candidate: id, accept: z.boolean() }).strict();
export const thresholdDecisionSchema = z
  .object({ proposal: id, approve: z.boolean(), note })
  .strict();
export const categoryDecisionSchema = z
  .object({
    request: id,
    decision: z.enum(['approved', 'rejected', 'linked']),
    note,
    category: id.nullable().optional(),
  })
  .strict();

/** The id the decision made (identifier, threshold or category), or null when none was. */
export const decidedSchema = z.object({ id: id.nullable() }).strict();

export type IdentifierDecision = z.infer<typeof identifierDecisionSchema>;
export type ThresholdDecision = z.infer<typeof thresholdDecisionSchema>;
export type CategoryDecision = z.infer<typeof categoryDecisionSchema>;
