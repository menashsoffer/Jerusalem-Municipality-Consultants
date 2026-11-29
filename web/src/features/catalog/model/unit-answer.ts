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
