import type { Db } from '../../server/db.ts';

// Reads of the caller's own access. RLS (profiles_read, role_grants_read) limits both to
// what this user may see; the user filter only picks their own rows.

export function profileOf(db: Db, userId: string) {
  return db
    .selectFrom('profiles')
    .select(['user_id', 'status', 'unit_id'])
    .where('user_id', '=', userId)
    .executeTakeFirst();
}

export function grantsOf(db: Db, userId: string) {
  return db
    .selectFrom('role_grants')
    .select(['role', 'unit_id', 'expires_at', 'revoked_at'])
    .where('user_id', '=', userId)
    .orderBy('role')
    .execute();
}
