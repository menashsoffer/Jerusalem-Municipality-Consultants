import { z } from 'zod';

// The answer is built from this schema, not from the rows as they are (server-layer guide,
// rule 11), so a new column never leaks by accident. guid accepts every UUID the database
// holds, including the fixed ids of seeded rows that carry no RFC version.

export const meSchema = z
  .object({
    userId: z.guid(),
    status: z.string().max(20),
    unitId: z.guid().nullable(),
    grants: z.array(z.object({ role: z.string().max(40), unitId: z.guid().nullable() }).strict()),
  })
  .strict();
