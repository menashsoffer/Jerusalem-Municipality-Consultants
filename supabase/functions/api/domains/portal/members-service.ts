import type { Db } from '../../server/db.ts';
import { ApiError } from '../../server/errors.ts';
import {
  accountSupplier,
  expireInvite,
  insertInvite,
  inviteSupplier,
  members,
  openInvite,
  requireOwner,
  revokeAccount,
  setInviteRole,
} from './members-queries.ts';
import type { InviteRequest } from './members-schemas.ts';

// The people of a supplier (moved from portal_members, portal_invite_member,
// portal_cancel_invite and portal_remove_member). The rules live in the tables.

export interface Context {
  readonly db: Db;
}

const UUID = /^[0-9a-f-]{36}$/u;

const decided = () =>
  new ApiError({ status: 404, code: 'P0002', message: 'reason:already_decided' });

export const listMembers = ({ db }: Context, supplier: string) => members(db, supplier);

/** Invites an address, or returns the open invite of it with the role updated. */
export async function inviteMember({ db }: Context, request: InviteRequest): Promise<string> {
  if (!UUID.test(request.supplier_id)) {
    throw new ApiError({ status: 404, code: 'P0002', message: 'reason:supplier_unavailable' });
  }
  // Staff may write invites too (their own rules), so the owner check comes first.
  await requireOwner(db, request.supplier_id);
  const role = request.role ?? 'member';
  const open = await openInvite(db, request.supplier_id, request.email);
  if (open !== undefined) {
    await setInviteRole(db, open, role);
    return open;
  }
  const created = await insertInvite(db, {
    supplier: request.supplier_id,
    address: request.email,
    role,
  });
  if (created === undefined) throw new ApiError({ status: 500, code: 'server', message: 'system' });
  return created;
}

export async function cancelInvite({ db }: Context, invite: string): Promise<void> {
  if ((await inviteSupplier(db, invite)) === null) throw decided();
  if ((await expireInvite(db, invite)) === 0) throw decided();
}

export async function removeMember({ db }: Context, account: string): Promise<void> {
  if ((await accountSupplier(db, account)) === null) throw decided();
  if ((await revokeAccount(db, account)) === 0) throw decided();
}
