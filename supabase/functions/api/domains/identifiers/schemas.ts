import { z } from 'zod';

// Shapes only. Who may suggest or decide, and what accepting does, live in the private SQL
// functions of 20261231000300, so a refusal answers as decide_kind_suggestion did.

export const kindDecisionSchema = z.object({ target: z.guid(), accept: z.boolean() }).strict();

export const suggestedSchema = z
  .object({ created: z.number().int(), unknown: z.number().int() })
  .strict();
export const decidedSchema = z.object({ status: z.string() }).strict();

export type KindDecision = z.infer<typeof kindDecisionSchema>;
