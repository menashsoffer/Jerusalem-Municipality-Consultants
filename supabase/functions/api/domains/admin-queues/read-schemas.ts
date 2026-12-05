import { z } from 'zod';

// Reads of the management queues. The answers are built in SQL as JSON; the site reads them as
// before. `days` is `all`, or a whole number: the range itself is checked in SQL (22023).

const DEFAULT_DAYS = 7;

export const daysSchema = z
  .union([z.literal('all'), z.string().regex(/^-?\d{1,9}$/u)])
  .optional()
  .transform((days) => (days === undefined ? DEFAULT_DAYS : days === 'all' ? null : Number(days)));

export const addressesSchema = z.looseObject({
  counts: z.looseObject({}),
  items: z.array(z.looseObject({})),
});
export const loadControlSchema = z.looseObject({
  jobs: z.array(z.looseObject({})),
  batches: z.array(z.looseObject({})),
  registries: z.array(z.looseObject({})),
  candidates: z.looseObject({}),
  identifiers_pending: z.number(),
  same_names: z.number(),
  venues: z.number(),
});
export const errorCasesSchema = z.array(z.looseObject({ id: z.number() }));

export type Days = z.output<typeof daysSchema>;
