import type { Db } from '../../server/db.ts';
import { ApiError, forbidden, invalid } from '../../server/errors.ts';
import {
  cancelChangeRow,
  decideChangeRow,
  decideProfileRow,
  insertChangeRequest,
  insertGrant,
  pendingUnit,
  revokeGrantRow,
} from './queries.ts';
import type {
  Approval,
  ChangeRequest,
  ChangeCancellation,
  ChangeDecision,
  Grant,
  GrantRevocation,
  ProfileDecision,
} from './schemas.ts';

// Profile decisions, role grants and access change requests (moved from the SQL functions
// decide_profile, grant_role, revoke_role, decide_access_change, cancel_access_change,
// approve_profile and request_access_change).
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

/** A note as approve_profile stored it: nullif(btrim(note), ''). */
function kept(note: string | null | undefined): string | null {
  const trimmed = note?.replace(/^ +| +$/gu, '') ?? '';
  return trimmed === '' ? null : trimmed;
}

const ROLES = ['viewer', 'editor', 'unit_manager', 'admin', 'auditor'];
const UNITLESS = ['admin', 'auditor'];

/**
 * Approves a waiting profile with the role the decider chose (approve_profile). The role's unit
 * is the one asked for, else the profile's own; an admin or auditor role has none. The profile
 * and grant triggers decide who may: an admin, or the profile's unit manager giving viewer or
 * editor in a unit they manage.
 */
export async function approveProfile({ db }: Context, request: Approval): Promise<void> {
  const { user, role, unit, note } = request;
  if (!ROLES.includes(role)) throw invalid('bad_choice');
  const waiting = await pendingUnit(db, user);
  if (waiting === undefined) throw forbidden();
  const unitless = UNITLESS.includes(role);
  const roleUnit = unitless ? null : (unit ?? waiting.unit);
  if (!unitless && roleUnit === null) throw invalid('required');
  const decided = await decideProfileRow(db, user, { status: 'active', note: kept(note) });
  if (decided === undefined) throw forbidden();
  await insertGrant(db, { user, role, unit: roleUnit });
}

/** An active user asks for a role, unit or details change; an admin's applies at once. */
export function requestChange({ db }: Context, request: ChangeRequest): Promise<string> {
  return insertChangeRequest(db, {
    kind: request.change_kind,
    why: request.why,
    role: request.wanted_role ?? null,
    unit: request.target_unit ?? null,
    grant: request.target_grant ?? null,
    details: request.new_details ?? null,
  });
}
