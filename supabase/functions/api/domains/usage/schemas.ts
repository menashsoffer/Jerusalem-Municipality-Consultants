import { z } from 'zod';

// Shapes only. The range rule, the batch checks and the hourly quota live in the private SQL
// functions of 20261231000300, so a refusal answers as the public functions did.

export const summarySchema = z
  .object({
    from_day: z.iso.date(),
    to_day: z.iso.date(),
    only_role: z.string().max(40).nullish(),
  })
  .strict();
// Each item is checked in SQL (private.check_usage_batch and record_web_telemetry).
export const eventsSchema = z.object({ events: z.array(z.looseObject({})).max(200) }).strict();

export const summaryAnswerSchema = z.looseObject({
  days: z.array(z.looseObject({})),
  screens: z.array(z.looseObject({})),
  actions: z.array(z.looseObject({})),
  steps: z.array(z.looseObject({})),
});

export type Summary = z.infer<typeof summarySchema>;
export type Events = z.infer<typeof eventsSchema>;
