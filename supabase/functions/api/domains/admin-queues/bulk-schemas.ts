import { z } from 'zod';

// Deciding several waiting items together (#517). Only these two types: the others need a
// note, a document or a role chosen for each item.

export const BULK_MAX = 50;

export const bulkDecisionSchema = z
  .object({
    type: z.enum(['identifier', 'kind']),
    ids: z.array(z.guid()).min(1).max(BULK_MAX),
    accept: z.boolean(),
  })
  .strict();

/**
 * done: decided as asked. sent: accepted, and an admin still has to approve the change.
 * already_decided: someone was first, or the supplier's kind is known by now.
 * one_by_one: the registry's name differs, the supplier has another waiting number, or a content
 * rule refused it. Nothing was saved, and its own screen explains why.
 * taken: the number belongs to another supplier. failed: unexpected, nothing was saved.
 */
export const OUTCOMES = [
  'done',
  'sent',
  'already_decided',
  'one_by_one',
  'taken',
  'failed',
] as const;

export const bulkResultSchema = z
  .object({
    results: z.array(z.object({ id: z.guid(), outcome: z.enum(OUTCOMES) }).strict()),
  })
  .strict();

export type BulkDecision = z.infer<typeof bulkDecisionSchema>;
export type Outcome = (typeof OUTCOMES)[number];
export type BulkResult = z.infer<typeof bulkResultSchema>;
