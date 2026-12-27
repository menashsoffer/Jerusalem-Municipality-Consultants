import type { Db } from '../../server/db.ts';
import { inboxRoles, waitingItems } from './inbox-queries.ts';
import { INBOX_TYPES, type Inbox, type InboxType } from './inbox-schemas.ts';

function typesFor(roles: { admin: boolean; manager: boolean }): readonly InboxType[] {
  if (roles.admin) return INBOX_TYPES;
  return roles.manager ? ['access'] : [];
}

/** Anyone signed in may ask, as in overview/admin; a role that decides nothing gets no types. */
export async function readInbox({ db }: { readonly db: Db }): Promise<Inbox> {
  const types = typesFor(await inboxRoles(db));
  return { types: [...types], items: types.length ? await waitingItems(db, types) : [] };
}
