import type { Membership } from '../../../catalog-model.ts';

export const PARENTS_SHOWN = 2;

/** Parent category names (a sub-category shows its parent), first-seen order, each once. */
export function parentCategoryNames(memberships: readonly Membership[]): string[] {
  const names = memberships
    .flatMap((m) => m.categories)
    .map((c) => (c.parentCategoryId ? c.parentCategoryName : c.categoryName));
  return [...new Set(names)].slice(0, PARENTS_SHOWN);
}

export interface RegisteredAt {
  name: string;
  /** How many other units or registries the supplier is registered at. */
  more: number;
}

/** The first unit (or the registry when a membership has no unit), and how many are left. */
export function registeredAt(memberships: readonly Membership[]): RegisteredAt | null {
  const [first] = memberships;
  if (!first) return null;
  const names = memberships.map((m) => (m.unitId === null ? m.registry : m.unit));
  return { name: names[0] ?? first.registry, more: new Set(names).size - 1 };
}
