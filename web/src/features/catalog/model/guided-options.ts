import type { CountEntry } from './counts.ts';
import type { Suggestions } from './suggestions.ts';

export const TOP_CATEGORIES = 12;

export type OptionKind = 'category' | 'supplier' | 'unit';

export interface GuidedOption {
  /** Unique DOM id, used by aria-activedescendant. */
  domId: string;
  kind: OptionKind;
  /** The category, supplier or unit id. */
  id: string;
  label: string;
  detail: string;
}

export const GROUP_LABELS: Record<OptionKind, string> = {
  category: 'תחומים',
  supplier: 'ספקים',
  unit: 'יחידות',
};

export const GROUP_ORDER: OptionKind[] = ['category', 'supplier', 'unit'];

/** Suggestions as one ordered list: categories, then suppliers, then units. */
export function flattenSuggestions(found: Suggestions, prefix: string): GuidedOption[] {
  const list: Omit<GuidedOption, 'domId'>[] = [
    ...found.categories.map((c) => ({
      kind: 'category' as const,
      id: c.id,
      label: c.name,
      detail: String(c.count),
    })),
    ...found.suppliers.map((s) => ({
      kind: 'supplier' as const,
      id: s.id,
      label: s.name,
      detail: s.unit,
    })),
    ...found.units.map((u) => ({ kind: 'unit' as const, id: u.id, label: u.name, detail: '' })),
  ];
  return list.map((option, index) => ({ ...option, domId: `${prefix}-option-${String(index)}` }));
}

/** The next active index; -1 means none. Wraps at both ends. */
export function moveActive(current: number, step: 1 | -1, total: number): number {
  if (total === 0) return -1;
  if (current === -1) return step === 1 ? 0 : total - 1;
  return (current + step + total) % total;
}

/** Root categories, the largest first. */
export function rankCategories(entries: CountEntry[]): CountEntry[] {
  return [...entries].sort(
    (a, b) =>
      b.count - a.count || a.label.localeCompare(b.label, 'he') || a.key.localeCompare(b.key),
  );
}
