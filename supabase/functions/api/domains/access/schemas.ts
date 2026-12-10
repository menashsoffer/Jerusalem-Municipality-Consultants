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
// The role and the kind are checked in SQL or the service, so an unknown one answers
// invalid:bad_choice as before.
export const approveSchema = z
  .object({ user: id, role: z.string().max(40), unit: id.nullish(), note })
  .strict();
export const changeRequestSchema = z
  .object({
    change_kind: z.string().max(40),
    why: z.string().max(4000),
    wanted_role: z.string().max(40).nullish(),
    target_unit: id.nullish(),
    target_grant: id.nullish(),
    new_details: z.record(z.string(), z.string().max(4000)).nullish(),
  })
  .strict();

export const grantedSchema = z.object({ grant_id: id }).strict();
export const requestedSchema = z.object({ request_id: id }).strict();

export type ProfileDecision = z.infer<typeof profileDecisionSchema>;
export type Grant = z.infer<typeof grantSchema>;
export type GrantRevocation = z.infer<typeof revokeGrantSchema>;
export type ChangeDecision = z.infer<typeof changeDecisionSchema>;
export type ChangeCancellation = z.infer<typeof cancelChangeSchema>;
export type Approval = z.infer<typeof approveSchema>;
export type ChangeRequest = z.infer<typeof changeRequestSchema>;
