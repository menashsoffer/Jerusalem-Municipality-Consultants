import { z } from 'zod';

// Shapes only. The rules (identifier check, quota, link decision, invite state) live in the
// migration, so the site gets the same `reason:<key>` answers as from the old SQL functions.

export const findSchema = z
  .object({ scheme: z.string().max(40), value: z.string().max(100) })
  .strict();
// supplier_id is checked in the service: a malformed one answers reason:supplier_unavailable.
export const linkRequestSchema = z
  .object({ supplier_id: z.string().max(100), proof_path: z.string().max(500).nullish() })
  .strict();
export const acceptSchema = z.object({ invite_id: z.guid() }).strict();

export const meSchema = z.looseObject({
  email: z.string(),
  accounts: z.array(z.looseObject({ id: z.guid() })),
  invites: z.array(z.looseObject({ id: z.guid() })),
});
export const foundSchema = z
  .object({ supplier_id: z.guid(), name: z.string() })
  .strict()
  .nullable();
export const linkSchema = z
  .object({ account_id: z.guid(), status: z.enum(['pending', 'active']) })
  .strict();

export type Find = z.infer<typeof findSchema>;
export type LinkRequest = z.infer<typeof linkRequestSchema>;
