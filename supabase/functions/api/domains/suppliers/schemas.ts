import { z } from 'zod';

// Shapes only. The text rules for a reason and a source stay in the suppliers trigger
// (check_rules), so the site gets the same `invalid:<key>` answers as before.

const id = z.guid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const statusSchema = z
  .object({
    supplier: id,
    active: z.boolean(),
    reason: z.string().max(4000).optional(),
    source: z.string().max(4000).optional(),
    changedOn: day.optional(),
  })
  .strict();
export const cancelChangeSchema = z.object({ request: id }).strict();

export type StatusChange = z.infer<typeof statusSchema>;
export type ChangeCancellation = z.infer<typeof cancelChangeSchema>;
