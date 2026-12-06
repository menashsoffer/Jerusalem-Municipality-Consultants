import { z } from 'zod';

// Shapes only. The rules (owner, role, address, quota, last owner) live in the migration
// 20261218000000, so the site gets the same `reason:<key>` answers as from the old functions.

export const membersRequestSchema = z.object({ supplier_id: z.guid() }).strict();
// supplier_id is checked in the service: a malformed one answers reason:supplier_unavailable.
// The role is checked by the table, so another value answers reason:bad_choice.
export const inviteRequestSchema = z
  .object({
    supplier_id: z.string().max(100),
    email: z.string().max(1000),
    role: z.string().max(40).optional(),
  })
  .strict();
export const cancelRequestSchema = z.object({ invite_id: z.guid() }).strict();
export const removeRequestSchema = z.object({ account_id: z.guid() }).strict();

export const membersSchema = z
  .object({
    members: z.array(z.looseObject({ id: z.guid() })),
    invites: z.array(z.looseObject({ id: z.guid() })),
  })
  .strict();
export const invitedSchema = z.object({ invite_id: z.guid() }).strict();

export type InviteRequest = z.infer<typeof inviteRequestSchema>;
