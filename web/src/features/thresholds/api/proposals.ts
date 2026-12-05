import { api } from '../../../data/api.ts';
import { decidedSchema } from '../../../data/identifier-decision.ts';
import { rows } from '../../../data/rpc.ts';
import { z } from '../../../data/zod.ts';
import { DataError } from '../../../data/client.ts';
import { invalidate } from '../../../data/screen-data.ts';
/** The screen's key in the screen data (state-management-spec-he.md 5.3). */
export const PROPOSALS_KEY = ['threshold-proposals'] as const;
const amount = z.number().positive();
export const thresholdSchema = z.object({
  id: z.string(),
  valid_from: z.iso.date(),
  valid_until: z.iso.date().nullable(),
  no_tender_max: amount,
  zuta4_max: amount,
  zuta6_max: amount,
  index_value: amount.nullable(),
  source: z.string(),
  is_official: z.boolean(),
});
export const proposalSchema = z.object({
  id: z.string(),
  valid_from: z.iso.date(),
  index_value: amount,
  no_tender_max: amount,
  zuta4_max: amount,
  zuta6_max: amount,
  source: z.string(),
  status: z.literal('pending'),
});
export type Proposal = z.infer<typeof proposalSchema>;
export type Threshold = z.infer<typeof thresholdSchema>;
export async function loadProposals() {
  const [proposals, thresholds] = await Promise.all([
    rows('threshold_proposals', { status: 'eq.pending' }, z.array(proposalSchema)),
    rows('thresholds', {}, z.array(thresholdSchema)),
  ]);
  return { proposals, thresholds };
}
/** A rejection carries its reason. 404 means another admin decided it already: the list on
 * screen is out of date then too, so it is refreshed before the error is shown. */
export async function decideProposal(id: string, approve: boolean, note: string | null = null) {
  try {
    const body = { proposal: id, approve, note };
    await api({ path: 'admin-queues/threshold-proposals/decide', body }, decidedSchema);
  } catch (error) {
    if (error instanceof DataError && error.status === 404) await invalidate(PROPOSALS_KEY);
    throw error;
  }
  await invalidate(PROPOSALS_KEY);
}
