import { z } from 'zod';

// Shapes only; the rules (deadline window, dates, amounts) are in service.ts and
// deadlines.ts, and the database keeps sealed offers hidden whatever this layer does.

const id = z.guid();
const day = z.string().max(20);

export const recordSchema = z
  .object({
    request: id,
    suppliers: z.array(id).min(1).max(100),
    channel: z.enum(['email', 'phone', 'portal', 'letter', 'other']),
    respondBy: day.nullable(),
  })
  .strict();

export const extendSchema = z
  .object({ request: id, respondBy: day, reason: z.string().max(500) })
  .strict();

const answerBase = { approachId: id, receivedOn: day, note: z.string().max(2000).nullable() };

export const answerSchema = z.discriminatedUnion('answer', [
  z
    .object({
      ...answerBase,
      answer: z.literal('offer'),
      offerAmount: z.string().max(20),
      offerIncludesVat: z.boolean(),
    })
    .strict(),
  z
    .object({
      ...answerBase,
      answer: z.literal('declined'),
      declineReason: z.enum(['no_capacity', 'not_our_field', 'too_short', 'other']),
    })
    .strict(),
]);

export const countSchema = z.object({ count: z.number().int().nonnegative() }).strict();

export const savedAnswerSchema = z
  .object({
    id,
    answer: z.enum(['offer', 'declined']),
    offerAmount: z.number().nullable(),
    offerIncludesVat: z.boolean().nullable(),
    declineReason: z.string().nullable(),
    note: z.string().nullable(),
    source: z.literal('staff'),
    receivedOn: z.iso.date(),
  })
  .strict();

export type Recording = z.infer<typeof recordSchema>;
export type Extension = z.infer<typeof extendSchema>;
export type StaffAnswer = z.infer<typeof answerSchema>;
export type SavedAnswer = z.infer<typeof savedAnswerSchema>;

export const listSchema = z.object({ request: id }).strict();
export const lastSchema = z.object({ suppliers: z.array(id).max(1000) }).strict();
export const awardSchema = z
  .object({ request: id, approach: id, note: z.string().max(4000).nullable() })
  .strict();

/** A sealed offer comes without its amount, VAT, note and file (the keys are left out). */
const listedAnswer = z
  .object({
    id,
    answer: z.enum(['offer', 'declined']),
    offerAmount: z.number().nullable().optional(),
    offerIncludesVat: z.boolean().nullable().optional(),
    declineReason: z.string().nullable(),
    note: z.string().nullable().optional(),
    filePath: z.string().nullable().optional(),
    source: z.enum(['portal', 'staff']),
    receivedOn: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();

export const approachListSchema = z.array(
  z
    .object({
      id,
      supplierId: id,
      supplierName: z.string(),
      channel: z.string(),
      approachedOn: z.iso.date(),
      respondBy: z.iso.date().nullable(),
      sealed: z.boolean(),
      answer: listedAnswer.nullable(),
    })
    .strict(),
);

export const lastListSchema = z.array(z.object({ supplierId: id, lastOn: z.iso.date() }).strict());

export type Award = z.infer<typeof awardSchema>;
export type ListedApproach = z.infer<typeof approachListSchema>[number];
