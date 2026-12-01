// What the account card and the home greeting call the signed-in person: the stored name, and
// the address only when no name is stored (navigation-spec-he.md 3.3).
import { useEffect, useState } from 'react';
import { getAdminSession } from '../data/rpc.ts';
import { myName, type NameTable, type PersonName } from '../data/my-name.ts';
import { tokenUserId } from '../data/snapshot.ts';

export interface AccountLabel {
  /** The full name, or the address's local part, or the personal area's title. */
  full: string;
  /** The circle's letter; null shows the person icon. */
  initial: string | null;
}

export function accountLabel(name: PersonName | null, email: string | null): AccountLabel {
  const full = name ? `${name.first} ${name.last}`.trim() : '';
  if (full) return { full, initial: full[0] ?? null };
  const local = email?.split('@')[0] ?? '';
  return { full: local || 'האזור האישי', initial: local[0]?.toUpperCase() ?? null };
}

/** The signed-in person's stored name; null while it loads, when signed out, or when none. */
export function useMyName(table: NameTable = 'profiles'): PersonName | null {
  const token = getAdminSession()?.token;
  const userId = token ? tokenUserId(token) : null;
  const [name, setName] = useState<{ key: string; value: PersonName | null } | null>(null);
  const key = userId ? `${table}:${userId}` : '';
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void myName(userId, table).then((value) => {
      if (live) setName({ key: `${table}:${userId}`, value });
    });
    return () => {
      live = false;
    };
  }, [userId, table]);
  return name?.key === key ? name.value : null;
}
