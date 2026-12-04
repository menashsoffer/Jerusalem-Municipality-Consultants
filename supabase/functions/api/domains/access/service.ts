import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import {
  cancelChangeRow,
  decideChangeRow,
  decideProfileRow,
  insertGrant,
  revokeGrantRow,
} from './queries.ts';
import type {
  ChangeCancellation,
  ChangeDecision,
  Grant,
  GrantRevocation,
  ProfileDecision,
} from './schemas.ts';

// Profile decisions, role grants and access change requests (moved from the SQL functions
// decide_profile, grant_role, revoke_role, decide_access_change and cancel_access_change).
// Who may do what is decided by the policies and triggers; a write they hide changes no row
// and answers 42501, as the old functions did.

export interface Context {
  readonly db: Db;
}

const DECISIONS = ['active', 'rejected'];

/** Approves or rejects a waiting profile and, on approval, gives it the first (viewer) role. */
export async function decideProfile({ db }: Context, request: ProfileDecision): Promise<void> {
  const { user, decision, note } = request;
  if (!decision || !DECISIONS.includes(decision)) {
    throw new ApiError({ status: 400, code: '22023', message: 'Request refused' });
  }
  const unit = await decideProfileRow(db, user, { status: decision, note: note ?? null });
  if (unit === undefined) throw forbidden();
  if (decision === 'active') await insertGrant(db, { user, role: 'viewer', unit });
}

export function grantRole({ db }: Context, request: Grant): Promise<string> {
  return insertGrant(db, { user: request.user, role: request.role, unit: request.unit ?? null });
}

export async function revokeRole({ db }: Context, request: GrantRevocation): Promise<void> {
  if ((await revokeGrantRow(db, request.grant)) === 0) throw forbidden();
}

export async function decideChange({ db }: Context, request: ChangeDecision): Promise<void> {
  const status = request.approve ? 'approved' : 'rejected';
  const change = { status, note: request.note ?? null };
  if ((await decideChangeRow(db, request.request, change)) === 0) throw forbidden();
}

export async function cancelChange({ db }: Context, request: ChangeCancellation): Promise<void> {
  if ((await cancelChangeRow(db, request.request)) === 0) throw forbidden();
}
