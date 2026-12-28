import type { Db } from '../../server/db.ts';
import { ApiError, forbidden } from '../../server/errors.ts';
import {
  checkNote,
  decideCandidate,
  decideProposal,
  decideRequest,
  insertCategory,
  insertIdentifier,
  insertThreshold,
  isAdmin,
  pendingCandidate,
  pendingProposal,
  pendingRequest,
  verifyIfSoleAdmin,
  type Request,
} from './queries.ts';
import type { CategoryDecision, IdentifierDecision, ThresholdDecision } from './schemas.ts';

// Decisions on the management queues (moved from the SQL functions decide_identifier_candidate,
// decide_threshold_proposal and decide_category_request). Admin only; a missing or already
// decided row is a 404 (P0002) as before. The rows they add and the rules of a decision are
// checked by the policies and triggers of 20261204000000 and 20261204000100.

export interface Context {
  readonly db: Db;
}

async function adminOnly(db: Db): Promise<void> {
  if (!(await isAdmin(db))) throw forbidden();
}

/** Missing or decided already: 404, so the site knows to refresh the list. */
function alreadyDecided(): ApiError {
  return new ApiError({ status: 404, code: 'P0002', message: 'reason:already_decided' });
}

/** The number belongs to another supplier (SQL unique violation 23505). */
async function addIdentifier(db: Db, row: Parameters<typeof insertIdentifier>[1]) {
  try {
    return await insertIdentifier(db, row);
  } catch (error) {
    if ((error as { code?: string }).code !== '23505') throw error;
    throw new ApiError({ status: 409, code: '23505', message: 'reason:identifier_taken' });
  }
}

/** Accepting adds the identifier; dismissing adds none. Returns the new identifier id or null. */
export async function decideIdentifier(
  { db }: Context,
  { candidate, accept }: IdentifierDecision,
): Promise<string | null> {
  await adminOnly(db);
  const row = await pendingCandidate(db, candidate);
  if (!row) throw alreadyDecided();
  const identifier = accept ? await addIdentifier(db, row) : null;
  if (identifier) await verifyIfSoleAdmin(db, identifier);
  await decideCandidate(db, candidate, { status: accept ? 'accepted' : 'dismissed', identifier });
  return identifier;
}

/** A note is needed to reject (rule decision_note) and checked when given to approve. */
export async function decideThreshold(
  { db }: Context,
  { proposal, approve, note }: ThresholdDecision,
): Promise<string | null> {
  await adminOnly(db);
  const row = await pendingProposal(db, proposal);
  if (!row) throw alreadyDecided();
  if (!approve || (note ?? '') !== '') await checkNote(db, note ?? null);
  const threshold = approve ? await insertThreshold(db, row) : null;
  const kept = note?.trim() ? note.trim() : null;
  const status = approve ? 'approved' : 'rejected';
  await decideProposal(db, proposal, { status, threshold, note: kept });
  return threshold;
}

/** Approved adds the category, linked uses the chosen one, rejected needs a reason. */
export async function decideCategory(
  { db }: Context,
  decision: CategoryDecision,
): Promise<string | null> {
  await adminOnly(db);
  const row = await pendingRequest(db, decision.request);
  if (!row) throw alreadyDecided();
  const category = await resolvedCategory(db, row, decision);
  await decideRequest(db, decision.request, {
    status: decision.decision,
    category,
    note: decision.note ?? null,
  });
  return category;
}

function resolvedCategory(db: Db, row: Request, decision: CategoryDecision) {
  if (decision.decision === 'linked') return Promise.resolve(decision.category ?? null);
  return decision.decision === 'approved' ? insertCategory(db, row) : Promise.resolve(null);
}
