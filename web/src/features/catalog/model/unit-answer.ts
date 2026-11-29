import type { Filters } from '../../../catalog-filter.ts';
import type { Supplier } from '../../../catalog-model.ts';
import type { CountEntry } from './counts.ts';
import { changeFilter, optionsFor } from './filters.ts';

/**
 * The entry key pressed in question 2, or an empty string for "לא משנה". An entry that is a
 * registry with no unit is answered through the registry filter.
 */
export function selectedUnitKey(filters: Filters, entries: CountEntry[]): string {
  if (filters.unit) return filters.unit;
  return entries.some((entry) => entry.key === filters.registry) ? filters.registry : '';
}

/** The entries with the user's unit moved to the front; unchanged when it is not among them. */
export function unitFirst(entries: CountEntry[], unitId: string | null): CountEntry[] {
  const mine = entries.find((entry) => entry.key === unitId);
  return mine ? [mine, ...entries.filter((entry) => entry !== mine)] : entries;
}

/** The filters after pressing `key`; pressing the pressed one, or "" ("לא משנה"), clears it. */
export function answerUnit(
  filters: Filters,
  suppliers: Supplier[],
  answer: { key: string; selected: string },
): Filters {
  const { key, selected } = answer;
  const cleared =
    selected === filters.unit ? { ...filters, unit: '' } : { ...filters, registry: '' };
  if (key === '' || key === selected) return cleared;
  const isUnit = optionsFor(suppliers, { registry: '', category: '' }).unit.some(
    (choice) => choice.value === key,
  );
  return changeFilter(cleared, { key: isUnit ? 'unit' : 'registry', value: key }, suppliers);
}
