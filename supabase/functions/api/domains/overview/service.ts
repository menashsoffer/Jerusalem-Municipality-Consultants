import type { Db } from '../../server/db.ts';
import { forbidden } from '../../server/errors.ts';
import {
  adminHomeCounts,
  adminQueueCounts,
  countSearch,
  homeCounts,
  lapsed,
  openRequests,
  popularSearches,
  requestsToAward,
  rolesOf,
  usersPending,
} from './queries.ts';
import type { AdminCounts, Home } from './schemas.ts';

// The home screen's counts and the search log (moved from home_overview, admin_overview and
// record_search). Only active members and admins see the home counts; each admin counter is
// shown only to the roles that handle it.

export interface Context {
  readonly db: Db;
  /** Today in Jerusalem, YYYY-MM-DD. */
  readonly today: string;
}

export async function homeOverview({ db, today }: Context): Promise<Home> {
  const roles = await rolesOf(db);
  if (!roles.admin && !roles.member) throw forbidden();
  const home: Home = {
    ...(await homeCounts(db)),
    my_open_requests: await openRequests(db),
    requests_to_award: await requestsToAward(db),
    lapsed: await lapsed(db, today),
    popular_searches: await popularSearches(db),
  };
  return roles.admin ? { ...home, ...(await adminHomeCounts(db)) } : home;
}

/** Anyone signed in may ask; a role without counters gets {}. */
export async function adminOverview({ db }: Pick<Context, 'db'>): Promise<AdminCounts> {
  const roles = await rolesOf(db);
  const counts: AdminCounts = {};
  if (roles.admin || roles.manager) counts.users_pending = await usersPending(db);
  return roles.admin ? { ...counts, ...(await adminQueueCounts(db)) } : counts;
}

/**
 * A search word in the form the log keeps: trimmed, single spaces, lower case, 2 to 40
 * characters and no digits (so phone and ID numbers are never kept). Null when not kept.
 */
export function searchTerm(raw: string): string | null {
  const term = raw.trim().replace(/\s+/gu, ' ').toLowerCase();
  if (term.length < 2 || term.length > 40 || /[0-9]/u.test(term)) return null;
  return term;
}

export async function recordSearch({ db }: Pick<Context, 'db'>, query: string): Promise<void> {
  const roles = await rolesOf(db);
  if (!roles.admin && !roles.member) throw forbidden();
  const term = searchTerm(query);
  if (term !== null) await countSearch(db, term);
}
