// The signed-in person's own name, for the account menu and the home greeting. Staff names live
// in `profiles`, supplier-side names in `portal_people`; RLS lets each person read their own row.
import { data } from './site.ts';
import { authorized } from './rpc.ts';
import { object, text } from './parse.ts';

export interface PersonName {
  first: string;
  last: string;
}
export type NameTable = 'profiles' | 'portal_people';

const loaded = new Map<string, Promise<PersonName | null>>();

function parseName(rows: unknown[]): PersonName | null {
  const row = rows[0];
  if (row === undefined) return null;
  const fields = object(row);
  const name = { first: text(fields.first_name).trim(), last: text(fields.last_name).trim() };
  return name.first || name.last ? name : null;
}

async function fetchName(userId: string, table: NameTable): Promise<PersonName | null> {
  try {
    const rows = await authorized((token) => data(token).list(table, { user_id: `eq.${userId}` }));
    return parseName(rows);
  } catch {
    // A nicety: without a name the menu shows the address, as before.
    return null;
  }
}

/** One request per person and table, shared by every caller on the page. */
export function myName(userId: string, table: NameTable): Promise<PersonName | null> {
  const key = `${table}:${userId}`;
  let pending = loaded.get(key);
  if (!pending) {
    pending = fetchName(userId, table);
    loaded.set(key, pending);
  }
  return pending;
}
