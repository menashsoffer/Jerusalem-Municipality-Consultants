import { z } from 'zod';

// Shapes only. Who may review and the date rule live in the migration (20261215000000), so a
// refusal answers 403 or 400 with the same codes as the old SQL functions.

const id = z.guid();
const day = z.iso.date();

export const reviewSchema = z.object({ version: id }).strict();
export const validitySchema = z.object({ version: id, valid_until: day.nullable() }).strict();
// The reason's length is checked in the service, so it answers 22023 as decide_membership did.
export const membershipDecisionSchema = z
  .object({ membership: id, approve: z.boolean(), note: z.string().max(4000).nullish() })
  .strict();

// The answers are built in SQL as JSON; the site reads them as before.
export const reviewsSchema = z.array(z.looseObject({ registry_id: id, version_id: id }));
export const reviewDetailSchema = z.looseObject({
  registry_id: id,
  version_id: id,
  members: z.array(z.looseObject({})),
});

export type Review = z.infer<typeof reviewSchema>;
export type Validity = z.infer<typeof validitySchema>;
export type MembershipDecision = z.infer<typeof membershipDecisionSchema>;
