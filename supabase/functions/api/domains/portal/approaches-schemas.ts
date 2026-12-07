import { z } from 'zod';

// Shapes only. The caller check lives in the migrations 20261221000000 (read) and
// 20261222000000 / 20261222000100 (answer, withdraw).

export const approachesRequestSchema = z.object({ supplier_id: z.guid() }).strict();

export const approachesSchema = z.array(z.looseObject({ id: z.guid() }));

const text = z.string().nullish();

export const answerRequestSchema = z
  .object({
    approach_id: z.guid(),
    answer: z.enum(['offer', 'declined']),
    offer_amount: z.union([z.number(), z.string()]).nullish(),
    offer_includes_vat: z.boolean().nullish(),
    decline_reason: text,
    note: text,
    file_path: text,
  })
  .strict();
export type AnswerRequest = z.infer<typeof answerRequestSchema>;

export const withdrawRequestSchema = z.object({ response_id: z.guid() }).strict();

export const answerOutputSchema = z.looseObject({ id: z.guid() });
