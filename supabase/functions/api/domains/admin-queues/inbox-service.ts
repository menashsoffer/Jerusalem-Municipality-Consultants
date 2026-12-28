import type { Db } from '../../server/db.ts';
import { inboxRoles, waitingItems, type WaitingRow } from './inbox-queries.ts';
import { INBOX_TYPES, type Inbox, type InboxType } from './inbox-schemas.ts';
import { sameName } from './names.ts';

function typesFor(roles: { admin: boolean; manager: boolean }): readonly InboxType[] {
  if (roles.admin) return INBOX_TYPES;
  return roles.manager ? ['access'] : [];
}

function withBulk({ alone, ...item }: WaitingRow): Inbox['items'][number] {
  const same = item.type === 'identifier' && alone && sameName(item.name, item.registered);
  return { ...item, bulk: item.type === 'kind' || same };
}

/** Anyone signed in may ask, as in overview/admin; a role that decides nothing gets no types. */
export async function readInbox({ db }: { readonly db: Db }): Promise<Inbox> {
  const types = typesFor(await inboxRoles(db));
  const rows = types.length ? await waitingItems(db, types) : [];
  return { types: [...types], items: rows.map(withBulk) };
}
