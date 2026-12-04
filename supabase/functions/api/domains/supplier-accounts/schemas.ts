import { z } from 'zod';

// Shapes only. The rules (roles, reasons, dates, status moves) live in the migrations, so the
// site gets the same `reason:<key>` answers as from the old SQL functions.

const id = z.guid();

export const inviteSchema = z.object({ supplier: id, email: z.string().max(320) }).strict();
// approve is checked in the service, so a missing or null value answers reason:bad_choice.
export const decideSchema = z
  .object({
    account: id,
    approve: z.boolean().nullish(),
    note: z.string().max(4000).nullish(),
  })
  .strict();
export const revokeSchema = z
  .object({ account: id, note: z.string().max(4000).nullish() })
  .strict();
export const areaSchema = z.object({ supplier: id }).strict();
export const documentDecisionSchema = z
  .object({
    document: id,
    approve: z.boolean().nullish(),
    note: z.string().max(4000).nullish(),
    correctedUntil: z.string().max(40).nullish(),
  })
  .strict();

export const invitedSchema = z.object({ invite_id: id }).strict();
// The queues are built in SQL as JSON; the site reads them as before.
export const rowsSchema = z.array(z.looseObject({ id }));

export type Invite = z.infer<typeof inviteSchema>;
export type AccountDecision = z.infer<typeof decideSchema>;
export type AccountRevocation = z.infer<typeof revokeSchema>;
export type DocumentDecision = z.infer<typeof documentDecisionSchema>;
