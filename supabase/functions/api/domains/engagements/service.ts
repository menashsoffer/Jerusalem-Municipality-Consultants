import type { Db } from '../../server/db.ts';
import { forbidden, invalid, notFound } from '../../server/errors.ts';
import {
  insertRequest,
  markCancelled,
  ruleProblem,
  statusOf,
  updateDetails,
  type RequestDetails,
} from './queries.ts';
import type { Cancellation, NewRequest, RequestChange } from './schemas.ts';

// Saving, editing and cancelling an engagement request (moved from the SQL functions
// create_/update_/cancel_engagement_request). A request is never deleted: route checks
// and approaches point at it, so "cancel" is a status with a note saying why.

export interface Context {
  readonly db: Db;
}

/** Only an open request can be edited; earlier route checks keep the input they ran on. */
const EDITABLE = new Set(['draft', 'submitted']);
/** An approved request can still be cancelled (the contract was not signed). */
const CANCELLABLE = new Set(['draft', 'submitted', 'approved']);

const trimSpaces = (value: string) => value.replace(/^ +| +$/gu, '');

function details(input: NewRequest | RequestChange): RequestDetails {
  return {
    subject: trimSpaces(input.subject),
    estimated_value: input.estimatedValue,
    value_includes_vat: input.valueIncludesVat,
    requested_exemption: input.requestedExemption === '' ? null : input.requestedExemption,
  };
}

async function requireStatus(db: Db, request: string, allowed: ReadonlySet<string>) {
  const status = await statusOf(db, request);
  if (status === undefined) throw notFound();
  if (!allowed.has(status)) throw invalid('request_closed');
}

export async function createRequest({ db }: Context, input: NewRequest) {
  return { id: await insertRequest(db, { unit_id: input.unitId, ...details(input) }) };
}

export async function updateRequest({ db }: Context, input: RequestChange): Promise<void> {
  await requireStatus(db, input.request, EDITABLE);
  if ((await updateDetails(db, input.request, details(input))) === 0) throw forbidden();
}

export async function cancelRequest({ db }: Context, input: Cancellation): Promise<void> {
  await requireStatus(db, input.request, CANCELLABLE);
  const note = trimSpaces(input.note);
  const problem = await ruleProblem(db, 'decision_note', note);
  if (problem !== null) throw invalid(problem);
  if ((await markCancelled(db, input.request, note)) === 0) throw forbidden();
}
