import type { Db } from '../../server/db.ts';
import { ApiError, forbidden, invalid } from '../../server/errors.ts';
import { deadlineOk, isSealed, realDay } from './deadlines.ts';
import {
  approachById,
  approachList,
  awardCandidate,
  isMember,
  lastApproaches,
  markAwarded,
  mayReadApproaches,
  approachesOf,
  hasCurrentAnswer,
  insertApproaches,
  insertStaffAnswer,
  israelToday,
  mayEditRequest,
  moveDeadlines,
  requestStatus,
} from './queries.ts';
import type {
  Award,
  Extension,
  ListedApproach,
  Recording,
  SavedAnswer,
  StaffAnswer,
} from './schemas.ts';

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

type ListRow = Awaited<ReturnType<typeof approachList>>[number];

function listedAnswer(row: ListRow): ListedApproach['answer'] {
  if (row.answer_id === null || row.answer === null || row.source === null) return null;
  const base = {
    id: row.answer_id,
    answer: row.answer as 'offer' | 'declined',
    declineReason: row.decline_reason,
    source: row.source as 'portal' | 'staff',
    receivedOn: row.received_on,
    createdAt: row.created_at ?? '',
  };
  if (row.sealed === true && row.answer === 'offer') return base;
  return {
    ...base,
    offerAmount: row.offer_amount,
    offerIncludesVat: row.offer_includes_vat,
    note: row.note,
    filePath: row.file_path,
  };
}

/** A request's approaches and answers, for its unit's staff (spec 6.4). */
export async function listApproaches({ db }: Context, request: string) {
  if (!(await mayReadApproaches(db, request))) throw forbidden();
  const today = await israelToday(db);
  return (await approachList(db, request)).map((row) => ({
    id: row.id,
    supplierId: row.supplier_id,
    supplierName: row.display_name,
    channel: row.channel,
    approachedOn: row.approached_on,
    respondBy: row.respond_by,
    sealed: isSealed(row.respond_by, today),
    answer: listedAnswer(row),
  }));
}

const MOST_SUPPLIERS = 50;

/** When each supplier was last approached by any unit, to spread the work. */
export async function lastApproached({ db }: Context, suppliers: readonly string[]) {
  if (!(await isMember(db))) throw forbidden();
  if (suppliers.length > MOST_SUPPLIERS) {
    throw new ApiError({ status: 400, code: '22023', message: 'Request refused' });
  }
  if (suppliers.length === 0) return [];
  const rows = await lastApproaches(db, suppliers);
  return rows.map((row) => ({ supplierId: row.supplier_id, lastOn: row.last_on }));
}

/**
 * Picks the winner: an approach of this request whose current answer is an offer past its
 * deadline. The database sets who and when, and checks the same again (check_award).
 */
export async function awardRequest({ db }: Context, input: Award): Promise<void> {
  await requireEditor(db, input.request);
  if (await requestClosed(db, input.request)) throw invalid('request_closed');
  const note = input.note === null ? null : input.note.trim() || null;
  if ((note ?? '').length > 2000) throw refuse('approach_award_note');
  const target = await awardCandidate(db, input.request, input.approach);
  const today = await israelToday(db);
  if (target === undefined || isSealed(target.respond_by, today) || target.answer !== 'offer') {
    throw refuse('approach_award_offer');
  }
  const award = {
    supplier_id: target.supplier_id,
    awarded_approach_id: target.id,
    award_note: note,
  };
  if ((await markAwarded(db, input.request, award)) === 0) throw forbidden();
}
