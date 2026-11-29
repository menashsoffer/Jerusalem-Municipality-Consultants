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
  validUntil: string | null;
}

/** The first unit (or the registry when a membership has no unit), and how many are left. */
export function registeredAt(memberships: readonly Membership[]): RegisteredAt | null {
  const [first] = memberships;
  if (!first) return null;
  const names = memberships.map((m) => (m.unitId === null ? m.registry : m.unit));
  return {
    name: names[0] ?? first.registry,
    more: new Set(names).size - 1,
    validUntil: first.validUntil,
  };
}

export interface ValidityText {
  label: 'עד' | 'פג';
  /** DD.MM.YYYY */
  date: string;
}

/** "עד" for a date today or later, "פג" for an earlier one, nothing without a date. */
export function validityText(validUntil: string | null, today: string): ValidityText | null {
  if (!validUntil) return null;
  const [year = '', month = '', day = ''] = validUntil.split('-');
  return { label: validUntil >= today ? 'עד' : 'פג', date: `${day}.${month}.${year}` };
}
