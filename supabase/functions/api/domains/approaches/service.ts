import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import { deadlineOk, isSealed, realDay } from './deadlines.ts';
import {
  approachById,
  approachesOf,
  hasCurrentAnswer,
  insertApproaches,
  insertStaffAnswer,
  israelToday,
  mayEditRequest,
  moveDeadlines,
  requestStatus,
} from './queries.ts';
import type { Extension, Recording, SavedAnswer, StaffAnswer } from './schemas.ts';

// Approaches to suppliers and the answers staff record for them (moved from the SQL
// functions record_supplier_approaches, extend_approach_deadline and record_approach_answer,
// supplier-approaches-spec-he.md 6). The refusals keep the old `reason:<key>` answers.

export interface Context {
  readonly db: Db;
}

const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/u;

function refuse(key: string, status = 400): ApiError {
  return new ApiError({
    status,
    code: status === 409 ? '23505' : '22023',
    message: `reason:${key}`,
  });
}

/** A request in one of these takes no more approaches or answers. */
const CLOSED = new Set(['cancelled', 'rejected', 'awarded', 'contracted']);

async function requestClosed(db: Db, request: string): Promise<boolean> {
  const status = await requestStatus(db, request);
  return status === undefined || CLOSED.has(status);
}

const trimSpaces = (value: string) => value.replace(/^ +| +$/gu, '');

async function requireEditor(db: Db, request: string) {
  if (!(await mayEditRequest(db, request))) throw forbidden();
}

export async function recordApproaches({ db }: Context, input: Recording) {
  const today = await israelToday(db);
  const due = input.respondBy === null || input.respondBy === '' ? null : input.respondBy;
  if (due !== null && !deadlineOk(due, today, null)) throw refuse('approach_deadline');
  await requireEditor(db, input.request);
  if (await requestClosed(db, input.request)) throw refuse('approach_closed');
  if (input.channel === 'portal' && due === null) throw refuse('approach_deadline');
  const rows = [...new Set(input.suppliers)].map((supplier) => ({
    request_id: input.request,
    supplier_id: supplier,
    approached_on: today,
    channel: input.channel,
    respond_by: due,
  }));
  return { count: await insertApproaches(db, rows) };
}

/** Moves every deadline still running forward, with a reason (spec 6.2). */
export async function extendDeadline({ db }: Context, input: Extension) {
  await requireEditor(db, input.request);
  const reason = trimSpaces(input.reason);
  if (reason.length < 3) throw refuse('change_reason_required');
  const today = await israelToday(db);
  const running = (await approachesOf(db, input.request)).filter((a) =>
    isSealed(a.respond_by, today),
  );
  const latest = running.reduce<string | null>(
    (max, a) => (max === null || (a.respond_by ?? '') > max ? a.respond_by : max),
    null,
  );
  if (latest === null || (await requestClosed(db, input.request))) {
    throw refuse('approach_closed');
  }
  if (!deadlineOk(input.respondBy, today, latest)) throw refuse('approach_deadline');
  const ids = running.map((a) => a.id);
  return {
    count: await moveDeadlines(db, ids, { respond_by: input.respondBy, deadline_note: reason }),
  };
}

function answerFields(input: StaffAnswer) {
  const note = input.note === null ? null : trimSpaces(input.note) || null;
  if (input.answer === 'offer') {
    const amount = Number(input.offerAmount);
    if (!AMOUNT.test(input.offerAmount) || amount <= 0) throw refuse('approach_amount');
    return {
      offerAmount: amount,
      offerIncludesVat: input.offerIncludesVat,
      declineReason: null,
      note,
    };
  }
  if (input.declineReason === 'other' && (note ?? '').length < 2) throw refuse('reason_required');
  return { offerAmount: null, offerIncludesVat: null, declineReason: input.declineReason, note };
}

async function openApproach(db: Db, input: StaffAnswer) {
  const target = await approachById(db, input.approachId);
  if (target === undefined) throw forbidden();
  await requireEditor(db, target.request_id);
  const today = await israelToday(db);
  const received = input.receivedOn;
  if (!realDay(received) || received < target.approached_on || received > today) {
    throw refuse('date_invalid');
  }
  const late = target.respond_by !== null && received > target.respond_by;
  if (late || (await requestClosed(db, target.request_id))) throw refuse('approach_closed');
  return target;
}

/** An answer that came by email, phone or letter, on or before the deadline (spec 6.3). */
export async function recordAnswer({ db }: Context, input: StaffAnswer): Promise<SavedAnswer> {
  const target = await openApproach(db, input);
  const fields = answerFields(input);
  if (await hasCurrentAnswer(db, target.id)) throw refuse('approach_answered', 409);
  const id = crypto.randomUUID();
  await insertStaffAnswer(db, {
    id,
    approach_id: target.id,
    answer: input.answer,
    offer_amount: fields.offerAmount,
    offer_includes_vat: fields.offerIncludesVat,
    decline_reason: fields.declineReason,
    note: fields.note,
    received_on: input.receivedOn,
  });
  return { id, answer: input.answer, ...fields, source: 'staff', receivedOn: input.receivedOn };
}
