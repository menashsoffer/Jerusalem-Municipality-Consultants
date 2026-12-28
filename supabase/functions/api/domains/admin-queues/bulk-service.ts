import type { Db } from '../../server/db.ts';
import { toFailure, type Failure } from '../../server/errors.ts';
import { decide as decideKind } from '../identifiers/service.ts';
import type { BulkDecision, BulkResult, Outcome } from './bulk-schemas.ts';
import { identifierFacts } from './inbox-queries.ts';
import { sameName } from './names.ts';
import { decideIdentifier } from './service.ts';

// Several decisions in one request. Each item is its own transaction through the same decision
// a single item takes, so its history reads the same and one refusal undoes nothing else.

export interface BulkContext {
  /** Runs one item as the caller, in a transaction of its own. */
  readonly run: <T>(work: (db: Db) => Promise<T>) => Promise<T>;
  /** Told of an item that failed in a way nobody expected. */
  readonly onFailure: (failure: Failure) => void;
}

type Item = Readonly<{ id: string; accept: boolean }>;

/** Similar names are not proof, so only an identical registry name is decided in bulk. */
async function oneIdentifier(db: Db, { id, accept }: Item): Promise<Outcome> {
  const facts = await identifierFacts(db, id);
  if (facts && !(facts.alone && sameName(facts.supplier, facts.registered))) return 'one_by_one';
  await decideIdentifier({ db }, { candidate: id, accept });
  return 'done';
}

async function oneKind(db: Db, { id, accept }: Item): Promise<Outcome> {
  const { status } = await decideKind({ db }, { target: id, accept });
  if (status === 'outdated') return 'already_decided';
  return status === 'pending' ? 'sent' : 'done';
}

const ONE = { identifier: oneIdentifier, kind: oneKind };
const REFUSED: Readonly<Record<number, Outcome>> = {
  // A content rule, such as a wrong check digit: the item's own screen says which.
  400: 'one_by_one',
  404: 'already_decided',
  409: 'taken',
};

/** A caller who may not decide is refused as a whole; every other refusal belongs to its item. */
export async function decideTogether(
  { run, onFailure }: BulkContext,
  { type, ids, accept }: BulkDecision,
): Promise<BulkResult> {
  const results: BulkResult['results'] = [];
  for (const id of new Set(ids)) {
    try {
      results.push({ id, outcome: await run((db) => ONE[type](db, { id, accept })) });
    } catch (error) {
      const failure = toFailure(error);
      if (failure.status === 403) throw error;
      const outcome = REFUSED[failure.status] ?? 'failed';
      if (outcome === 'failed') onFailure(failure);
      results.push({ id, outcome });
    }
  }
  return { results };
}
