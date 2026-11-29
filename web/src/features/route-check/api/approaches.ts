// The approaches of a saved request and their answers (supplier-approaches-spec-he.md 6.2).
// The database keeps an offer's amount, note and file out until the deadline has passed.
import { api } from '../../../data/api.ts';
import { z } from '../../../data/zod.ts';
import { CHANNELS } from '../model/approaches.ts';
import '../model/approach-reasons.ts';
import { savedChanged } from './saved.ts';

// A sealed offer comes without its amount, VAT, note and file (the keys are left out).
const answerSchema = z
  .object({
    id: z.string(),
    answer: z.enum(['offer', 'declined']),
    declineReason: z.string().nullable(),
    source: z.enum(['portal', 'staff']),
    receivedOn: z.string().nullable(),
    createdAt: z.string(),
    offerAmount: z.number().nullish(),
    offerIncludesVat: z.boolean().nullish(),
    note: z.string().nullish(),
    filePath: z.string().nullish(),
  })
  .transform((a) => ({
    id: a.id,
    answer: a.answer,
    decline_reason: a.declineReason,
    source: a.source,
    received_on: a.receivedOn,
    created_at: a.createdAt,
    ...(a.offerAmount !== undefined && { offer_amount: a.offerAmount }),
    ...(a.offerIncludesVat !== undefined && { offer_includes_vat: a.offerIncludesVat }),
    ...(a.note !== undefined && { note: a.note }),
    ...(a.filePath !== undefined && { file_path: a.filePath }),
  }));

const approachSchema = z
  .object({
    id: z.string(),
    supplierId: z.string(),
    supplierName: z.string(),
    channel: z.enum(CHANNELS).catch('other'),
    approachedOn: z.iso.date(),
    respondBy: z.iso.date().nullable(),
    sealed: z.boolean(),
    answer: answerSchema.nullable(),
  })
  .transform((a) => ({
    id: a.id,
    supplier_id: a.supplierId,
    supplier_name: a.supplierName,
    channel: a.channel,
    approached_on: a.approachedOn,
    respond_by: a.respondBy,
    sealed: a.sealed,
    answer: a.answer,
  }));
export type RequestApproach = z.output<typeof approachSchema>;

const countSchema = z.object({ count: z.number().int() }).transform((c) => c.count);

export function loadRequestApproaches(request: string): Promise<RequestApproach[]> {
  return api({ path: 'approaches/list', body: { request } }, z.array(approachSchema));
}

/** An answer that reached staff by email, phone or letter (spec 6.3). */
export interface StaffAnswer {
  approachId: string;
  receivedOn: string;
  note: string;
  offer?: { amount: string; includesVat: boolean };
  declineReason?: string;
}

export async function recordAnswer(input: StaffAnswer): Promise<void> {
  const body = {
    approachId: input.approachId,
    receivedOn: input.receivedOn,
    note: input.note,
    ...(input.offer
      ? {
          answer: 'offer' as const,
          offerAmount: input.offer.amount,
          offerIncludesVat: input.offer.includesVat,
        }
      : { answer: 'declined' as const, declineReason: input.declineReason ?? 'other' }),
  };
  await api({ path: 'approaches/answer', body }, z.unknown());
}

/** Moves every open deadline of the request forward; returns how many moved. */
export function extendDeadline(request: string, respondBy: string, reason: string) {
  return api({ path: 'approaches/extend', body: { request, respondBy, reason } }, countSchema);
}

/** Picks the winner and closes the request (stage C, 25.11); the database checks the offer. */
export async function awardRequest(request: string, approach: string, note: string) {
  const body = { request, approach, note: note.trim() || null };
  await api({ path: 'approaches/award', body }, z.null());
  void savedChanged();
}
