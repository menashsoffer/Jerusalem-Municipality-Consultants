import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import {
  areaAccounts,
  checkedAddress,
  documentQueue,
  insertInvite,
  isAdmin,
  linkQueue,
  openInvite,
  updateAccount,
  updateDocument,
} from './queries.ts';
import type { AccountDecision, AccountRevocation, DocumentDecision, Invite } from './schemas.ts';

// Supplier links and documents (moved from the SQL functions invite_, decide_ and
// revoke_supplier_account, supplier_link_queue, supplier_area_accounts, supplier_document_queue
// and decide_supplier_document). The refusals keep their old answers.

export interface Context {
  readonly db: Db;
}

function refused(status: number, code: string, key: string): ApiError {
  return new ApiError({ status, code, message: `reason:${key}` });
}

const NOTE_MIN = 2;
const noteProblem = (note: string | null | undefined) => (note ?? '').trim().length < NOTE_MIN;

/** Staff invite a person through an email the supplier has; a repeat returns the open invite. */
export async function invite({ db }: Context, request: Invite): Promise<string> {
  const address = await checkedAddress(db, request.supplier, request.email);
  return (
    (await openInvite(db, request.supplier, address)) ??
    (await insertInvite(db, request.supplier, address))
  );
}

/** The old functions' order: admin, then the choice, then the reason, then the row. */
async function requireDecision(db: Db, approve: boolean | null | undefined, note?: string | null) {
  if (!(await isAdmin(db))) throw forbidden();
  if (approve === null || approve === undefined) throw refused(400, '22023', 'bad_choice');
  if (!approve && noteProblem(note)) throw refused(400, '22023', 'reason_required');
  return approve;
}

export async function decideAccount({ db }: Context, decision: AccountDecision): Promise<void> {
  const approve = await requireDecision(db, decision.approve, decision.note);
  const change = {
    status: approve ? 'active' : 'rejected',
    note: decision.note ?? null,
    from: ['pending'],
  };
  if ((await updateAccount(db, decision.account, change)) === 0) {
    throw refused(404, 'P0002', 'already_decided');
  }
}

export async function revokeAccount({ db }: Context, revocation: AccountRevocation) {
  if (!(await isAdmin(db))) throw forbidden();
  if (noteProblem(revocation.note)) throw refused(400, '22023', 'reason_required');
  const change = { status: 'revoked', note: revocation.note ?? null, from: ['pending', 'active'] };
  if ((await updateAccount(db, revocation.account, change)) === 0) {
    throw refused(404, 'P0002', 'already_decided');
  }
}

/** Approves a waiting document (with a corrected date when given) or rejects it with a reason. */
export async function decideDocument({ db }: Context, decision: DocumentDecision): Promise<void> {
  const approve = await requireDecision(db, decision.approve, decision.note);
  const change = {
    status: approve ? 'approved' : 'rejected',
    note: decision.note ?? null,
    until: approve ? (decision.correctedUntil ?? null) : null,
  };
  if ((await updateDocument(db, decision.document, change)) === 0) {
    throw refused(404, 'P0002', 'already_decided');
  }
}

/** The role checks stay in the SQL read functions, which say 42501 to the wrong role. */
export const pendingLinks = ({ db }: Context) => linkQueue(db);
export const pendingDocuments = ({ db }: Context) => documentQueue(db);
export const supplierAccounts = ({ db }: Context, supplier: string) => areaAccounts(db, supplier);
