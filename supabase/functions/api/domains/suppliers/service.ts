import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import {
  addContact,
  auditOf,
  changeChecks,
  contactsOf,
  holdersOf,
  identifiersOf,
  insertChange,
  insertIdentifier,
  insertMembership,
  insertSupplier,
  isActiveSupplier,
  isAdmin,
  markChangeCancelled,
  markChangeDecided,
  mayDecideChanges,
  mayWriteIn,
  placeOf,
  updateStatus,
  type StatusColumns,
} from './queries.ts';
import type {
  ChangeCancellation,
  ChangeDecision,
  Membership,
  StatusChange,
  SupplierChange,
  SupplierDetail,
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

/** The page's identifiers, current contacts and, for an admin, the history of its rows. */
export async function supplierDetail({ db }: Context, supplier: string): Promise<SupplierDetail> {
  const identifiers = await identifiersOf(db, supplier);
  const contacts = (await contactsOf(db, supplier)).map(({ map_result, map_label, ...rest }) => ({
    ...rest,
    map: map_result === null ? null : { result: map_result, label: map_label },
  }));
  const audit = (await isAdmin(db)) ? await auditOf(db, supplier) : null;
  return { identifiers, contacts, audit };
}

/** A refused input or state, answered as the old function's errcode 22023. */
const refused = () => new ApiError({ status: 400, code: '22023', message: 'Request refused' });
const SCHEMES: ReadonlySet<string> = new Set(['company', 'nonprofit', 'vat_dealer']);

/** The pool version and field must match, and the caller must edit in the owning unit. */
async function checkPlace(db: Db, membership: Membership) {
  const version = blankAsNull(membership.registry_version_id);
  const field = blankAsNull(membership.registry_field_id);
  const place = version && field ? await placeOf(db, version, field) : undefined;
  if (!version || !field || !place) throw refused();
  if (!(await mayWriteIn(db, place.unit))) throw forbidden();
  return { version, field };
}

/** An official number needs its scheme; one that another supplier holds is refused. */
async function checkIdentifier(db: Db, membership: Membership, supplier: string | null) {
  const number = text(membership.identifier);
  const scheme = blankAsNull(membership.identifier_scheme);
  if ((number === null) !== (scheme === null)) throw refused();
  if (number === null || scheme === null) return null;
  if (!SCHEMES.has(scheme)) throw refused();
  const holders = await holdersOf(db, number);
  if (holders.some((holder) => holder !== supplier)) {
    throw new ApiError({ status: 409, code: '23505', message: 'reason:identifier_taken' });
  }
  return holders.length === 0 ? { scheme, value: number } : null;
}

/**
 * Adds a supplier (chosen or new) to a pool, with its official number, phone and email. One
 * transaction: the supplier and its first membership are saved together or not at all.
 */
export async function saveMembership({ db }: Context, membership: Membership): Promise<string> {
  const { version, field } = await checkPlace(db, membership);
  const chosen = blankAsNull(membership.supplier_id);
  if (chosen !== null && !(await isActiveSupplier(db, chosen))) {
    throw new ApiError({ status: 400, code: '22023', message: 'reason:supplier_unavailable' });
  }
  const identifier = await checkIdentifier(db, membership, chosen);
  const kind = blankAsNull(membership.entity_kind) ?? 'unknown';
  const supplier =
    chosen ?? (await insertSupplier(db, membership.display_name?.trim() ?? '', kind));
  if (identifier) await insertIdentifier(db, { supplier_id: supplier, ...identifier });
  await insertMembership(db, {
    supplier_id: supplier,
    registry_version_id: version,
    registry_field_id: field,
    registered_from: blankAsNull(membership.registered_from),
    registered_until: blankAsNull(membership.registered_until),
    engagement_started_on: blankAsNull(membership.engagement_started_on),
  });
  for (const contact of ['phone', 'email'] as const) {
    const value = text(membership[contact]);
    if (value !== null) await addContact(db, { supplier_id: supplier, kind: contact, value });
  }
  return supplier;
}
