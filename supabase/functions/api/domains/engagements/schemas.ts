import { z } from 'zod';

// Shapes only. The content rules (subject length, amount, exemption form) stay in the
// database trigger, so the site gets the same `invalid:<key>` answers as before; the limits
// here only stop oversized input before it reaches the database.

const id = z.guid();

const details = {
  subject: z.string().max(1000),
  estimatedValue: z.number().max(1e12),
  valueIncludesVat: z.boolean(),
  requestedExemption: z.string().max(20).nullable(),
};

export const createSchema = z.object({ unitId: id, ...details }).strict();
export const updateSchema = z.object({ request: id, ...details }).strict();
export const cancelSchema = z.object({ request: id, note: z.string().max(4000) }).strict();
export const createdSchema = z.object({ id }).strict();

export type NewRequest = z.infer<typeof createSchema>;
export type RequestChange = z.infer<typeof updateSchema>;
export type Cancellation = z.infer<typeof cancelSchema>;
