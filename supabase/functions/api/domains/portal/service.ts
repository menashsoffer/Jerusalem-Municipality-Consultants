import type { Db } from '../../server/db.ts';
import { ApiError } from '../../server/errors.ts';
import { accept, find, insertLink, me } from './queries.ts';
import type { Find, LinkRequest } from './schemas.ts';

// The supplier identity functions (moved from portal_me, portal_find_supplier,
// portal_request_link and portal_accept_invite). The checks live in SQL and keep their answers.

export interface Context {
  readonly db: Db;
}

const UUID = /^[0-9a-f-]{36}$/u;

export const whoAmI = ({ db }: Context) => me(db);
export const findSupplier = ({ db }: Context, request: Find) =>
  find(db, request.scheme, request.value);
export const acceptInvite = ({ db }: Context, invite: string) => accept(db, invite);

/** Requests a link; the insert trigger decides active (email match) or pending (proof). */
export async function requestLink({ db }: Context, request: LinkRequest) {
  if (!UUID.test(request.supplier_id)) {
    throw new ApiError({ status: 404, code: 'P0002', message: 'reason:supplier_unavailable' });
  }
  return insertLink(db, request.supplier_id, request.proof_path ?? null);
}
