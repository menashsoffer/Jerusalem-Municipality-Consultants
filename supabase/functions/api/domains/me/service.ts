import type { Db } from '../../server/db.ts';
import { grantsOf, profileOf } from './queries.ts';

// Who the caller is and which roles they hold now. The test route of the skeleton: it
// runs the whole chain (token, transaction as the user, RLS, Kysely) on one small read.

export interface Grant {
  readonly role: string;
  readonly unitId: string | null;
}

export interface Me {
  readonly userId: string;
  /** The profile's review state, or `none` before the person asked for access. */
  readonly status: string;
  readonly unitId: string | null;
  readonly grants: readonly Grant[];
}

export interface MeInput {
  readonly db: Db;
  readonly userId: string;
  /** ISO instant; a grant that expired by then is left out. */
  readonly now: string;
}

export function isCurrent(
  grant: { expires_at: string | null; revoked_at: string | null },
  now: string,
) {
  if (grant.revoked_at !== null) return false;
  return grant.expires_at === null || Date.parse(grant.expires_at) > Date.parse(now);
}

export async function whoAmI({ db, userId, now }: MeInput): Promise<Me> {
  const profile = await profileOf(db, userId);
  const grants = profile?.status === 'active' ? await grantsOf(db, userId) : [];
  return {
    userId,
    status: profile?.status ?? 'none',
    unitId: profile?.unit_id ?? null,
    grants: grants
      .filter((grant) => isCurrent(grant, now))
      .map((grant) => ({ role: grant.role, unitId: grant.unit_id })),
  };
}
