import type { Supplier } from '../../../catalog-model.ts';

type Named = Pick<Supplier, 'id' | 'name'>;

/** The name from its first letter on; a name with no letter keeps its full text. */
export function nameSortKey(name: string): string {
  const match = /\p{L}/u.exec(name);
  return match ? name.slice(match.index) : name;
}

export function compareNames(a: Named, b: Named): number {
  const byKey = nameSortKey(a.name).localeCompare(nameSortKey(b.name), 'he');
  if (byKey !== 0) return byKey;
  const byName = a.name.localeCompare(b.name, 'he');
  if (byName !== 0) return byName;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export function sortByName(suppliers: Supplier[]): Supplier[] {
  return [...suppliers].sort(compareNames);
}
