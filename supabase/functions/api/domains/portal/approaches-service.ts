import type { Db } from '../../server/db.ts';
import { ApiError } from '../../server/errors.ts';
import {
  approaches,
  insertResponse,
  readResponse,
  withdrawResponse,
} from './approaches-queries.ts';
import type { AnswerRequest } from './approaches-schemas.ts';

// The approaches of a supplier and its answers (moved from portal_approaches,
// portal_answer_approach and portal_withdraw_answer). The rules live in approach_responses.

export interface Context {
  readonly db: Db;
}

const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/u;

export const listApproaches = ({ db }: Context, supplier: string) => approaches(db, supplier);

// An amount the old function refused is passed on as none: the trigger then refuses an offer
// without one as reason:approach_amount, after the checks that come first, as before.
const amountOf = (value: AnswerRequest['offer_amount']) => {
  const text = value === null || value === undefined ? '' : String(value);
  return AMOUNT.test(text) ? text : null;
};

export async function answerApproach({ db }: Context, request: AnswerRequest): Promise<unknown> {
  const id = await insertResponse(db, { ...request, offer_amount: amountOf(request.offer_amount) });
  if (id === undefined) throw new ApiError({ status: 500, code: 'server', message: 'system' });
  return readResponse(db, id);
}

export async function withdrawAnswer({ db }: Context, response: string): Promise<void> {
  if ((await withdrawResponse(db, response)) === 0) {
    throw new ApiError({ status: 404, code: 'P0002', message: 'reason:supplier_unavailable' });
  }
}
