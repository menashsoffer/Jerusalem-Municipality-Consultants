import { z } from 'zod';

// Shapes only. The rules (roles, units, reasons, status moves) live in the migration, so the
// site gets the same `invalid:<key>` and `reason:<key>` answers as from the old SQL functions.

const id = z.guid();
const note = z.string().max(4000).nullish();

// The decision is checked in the service, so a missing value answers 22023 as before.
export const profileDecisionSchema = z
  .object({ user: id, decision: z.string().max(40).nullish(), note })
  .strict();
export const grantSchema = z
  .object({ user: id, role: z.string().max(40), unit: id.nullish() })
  .strict();
export const revokeGrantSchema = z.object({ grant: id }).strict();
export const changeDecisionSchema = z.object({ request: id, approve: z.boolean(), note }).strict();
export const cancelChangeSchema = z.object({ request: id }).strict();

export const grantedSchema = z.object({ grant_id: id }).strict();

export type ProfileDecision = z.infer<typeof profileDecisionSchema>;
export type Grant = z.infer<typeof grantSchema>;
export type GrantRevocation = z.infer<typeof revokeGrantSchema>;
export type ChangeDecision = z.infer<typeof changeDecisionSchema>;
export type ChangeCancellation = z.infer<typeof cancelChangeSchema>;
