import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import { isAdmin, markChangeCancelled, updateStatus, type StatusColumns } from './queries.ts';
import type { ChangeCancellation, StatusChange } from './schemas.ts';

// A supplier's status and the cancelling of a waiting change (moved from the SQL functions
// set_supplier_status and cancel_supplier_change). The refusals keep their old answers.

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
