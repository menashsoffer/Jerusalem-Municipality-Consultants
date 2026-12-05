import type { Db } from '../../server/db.ts';
import { forbidden } from '../../server/errors.ts';
import { registryReview, registryReviews, updateValidity } from './queries.ts';
import type { Review, Validity } from './schemas.ts';

// Registry verification (moved from registry_reviews, registry_review and
// set_registry_validity). An unknown version answers 403 like the old functions.

export interface Context {
  readonly db: Db;
}

export const listReviews = ({ db }: Context) => registryReviews(db);
export const readReview = ({ db }: Context, { version }: Review) => registryReview(db, version);

export async function setValidity({ db }: Context, input: Validity): Promise<void> {
  if ((await updateValidity(db, input.version, input.valid_until)) === 0) throw forbidden();
}
