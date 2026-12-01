import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import {
  changeChecks,
  insertChange,
  isAdmin,
  markChangeCancelled,
  markChangeDecided,
  mayDecideChanges,
  updateStatus,
  type StatusColumns,
} from './queries.ts';
import type {
  ChangeCancellation,
  ChangeDecision,
  StatusChange,
  SupplierChange,
} from './schemas.ts';

// A supplier's status and its changes (moved from the SQL functions set_supplier_status,
// check_, submit_, decide_ and cancel_supplier_change). The refusals keep their old answers.

export interface Context {
  readonly db: Db;
}

function refusedAs404(key: string): ApiError {
  return new ApiError({ status: 404, code: 'P0002', message: `reason:${key}` });
}

/** Empty or spaces only reads as no value, as the old function's nullif(trim(...)). */
const text = (value: string | undefined) => {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
};

function columns(change: StatusChange): StatusColumns {
  if (change.active) {
    return { status: 'active', status_reason: null, status_source: null, status_changed_on: null };
  }
  return {
    status: 'inactive',
    status_reason: text(change.reason),
    status_source: text(change.source),
    status_changed_on: change.changedOn ?? null,
  };
}

/** Admin only. Inactive needs a reason and a date (the suppliers row rules); active clears them. */
export async function setStatus({ db }: Context, change: StatusChange): Promise<void> {
  if (!(await isAdmin(db))) throw forbidden();
  if ((await updateStatus(db, change.supplier, columns(change))) === 0) {
    throw refusedAs404('supplier_unavailable');
  }
}

export async function cancelChange({ db }: Context, input: ChangeCancellation): Promise<void> {
  if ((await markChangeCancelled(db, input.request)) === 0) {
    throw refusedAs404('already_decided');
  }
}

/** '' or missing reads as none, as the old function's nullif(change ->> ..., ''). */
const blankAsNull = (value: string | undefined) =>
  value === undefined || value === '' ? null : value;

/** What the checks say of a change, saving nothing. */
export function checkChange({ db }: Context, change: SupplierChange): Promise<unknown> {
  return changeChecks(db, change);
}

/** Saves a change: green or an admin's at once, yellow waits, red is refused (in SQL). */
export function submitChange({ db }: Context, change: SupplierChange) {
  return insertChange(db, {
    supplier_id: change.supplier_id,
    change_kind: change.kind,
    contact_kind: blankAsNull(change.contact_kind),
    contact_id: blankAsNull(change.contact_id),
    new_value: change.value,
    reason: change.reason ?? null,
  });
}

/**
 * Approves or rejects a waiting change. Who may decide which change, not one's own, a reason
 * to reject and a change still current are checked by the stage_change trigger.
 */
export async function decideChange({ db }: Context, decision: ChangeDecision): Promise<void> {
  if (!(await mayDecideChanges(db))) throw forbidden();
  const decided = await markChangeDecided(db, decision);
  if (decided === 0) throw refusedAs404('already_decided');
}
