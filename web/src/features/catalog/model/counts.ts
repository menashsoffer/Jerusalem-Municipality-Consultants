import type { Membership, Supplier } from '../../../catalog-model.ts';

export interface CountEntry {
  key: string;
  label: string;
  count: number;
}

type Tally = Map<string, { label: string; ids: Set<string> }>;

/** The set of supplier ids counted under `key`, created on first use. */
function idsFor(tally: Tally, key: string, label: string): Set<string> {
  const entry = tally.get(key) ?? { label, ids: new Set<string>() };
  tally.set(key, entry);
  return entry.ids;
}

function toEntries(tally: Tally): CountEntry[] {
  return [...tally].map(([key, { label, ids }]) => ({ key, label, count: ids.size }));
}

function inCategory(membership: Membership, categoryId: string): boolean {
  return membership.categories.some((c) => (c.parentCategoryId ?? c.categoryId) === categoryId);
}

/** Distinct active suppliers per parent category; a sub-category counts toward its parent. */
export function countByCategory(suppliers: Supplier[]): CountEntry[] {
  const tally: Tally = new Map();
  for (const supplier of suppliers) {
    if (supplier.inactive !== null) continue;
    for (const membership of supplier.memberships) {
      for (const c of membership.categories) {
        const key = c.parentCategoryId ?? c.categoryId;
        const label = c.parentCategoryId ? c.parentCategoryName : c.categoryName;
        idsFor(tally, key, label).add(supplier.id);
      }
    }
  }
  return toEntries(tally);
}

function compareEntries(a: CountEntry, b: CountEntry): number {
  return b.count - a.count || a.label.localeCompare(b.label, 'he') || a.key.localeCompare(b.key);
}

/** Distinct active suppliers per unit, optionally only memberships in one parent category. */
export function countByUnit(suppliers: Supplier[], categoryId?: string): CountEntry[] {
  const tally: Tally = new Map();
  for (const supplier of suppliers) {
    if (supplier.inactive !== null) continue;
    for (const m of supplier.memberships) {
      if (categoryId !== undefined && !inCategory(m, categoryId)) continue;
      const ids =
        m.unitId === null
          ? idsFor(tally, m.registryId, m.registry)
          : idsFor(tally, m.unitId, m.unit);
      ids.add(supplier.id);
    }
  }
  return toEntries(tally).sort(compareEntries);
}
