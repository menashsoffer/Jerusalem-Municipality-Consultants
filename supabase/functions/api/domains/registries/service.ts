import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import {
  registryReview,
  registryReviews,
  reviewsMembership,
  updateMembership,
  updateValidity,
} from './queries.ts';
import type { MembershipDecision, Review, Validity } from './schemas.ts';

// Registry verification (moved from registry_reviews, registry_review and
// set_registry_validity), and deciding a membership (decide_membership). An unknown version
// or membership answers 403 like the old functions.

export interface Context {
  readonly db: Db;
}

export const listReviews = ({ db }: Context) => registryReviews(db);
export const readReview = ({ db }: Context, { version }: Review) => registryReview(db, version);

export async function setValidity({ db }: Context, input: Validity): Promise<void> {
  if ((await updateValidity(db, input.version, input.valid_until)) === 0) throw forbidden();
}

const REFUSED = { status: 400, code: '22023', message: 'Request refused' };

/** The trimmed reason or null; refused when too long, or too short for a rejection. */
function reasonOf({ approve, note }: MembershipDecision): string | null {
  const reason = note?.trim() ?? '';
  if (reason.length > 500 || (!approve && reason.length < 2)) throw new ApiError(REFUSED);
  return reason === '' ? null : reason;
}

/** Verifies or rejects a membership; a rejection needs a reason of 2 to 500 characters. */
export async function decideMembership({ db }: Context, input: MembershipDecision): Promise<void> {
  const reason = reasonOf(input);
  if (!(await reviewsMembership(db, input.membership))) throw forbidden();
  const status = input.approve ? 'verified' : 'rejected';
  await updateMembership(db, input.membership, { status, note: reason });
}
