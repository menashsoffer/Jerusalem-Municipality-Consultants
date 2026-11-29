import type { Supplier } from '../../../catalog-model.ts';
import { normalize } from '../../../catalog-search.ts';
import { countByCategory, countByUnit } from './counts.ts';
import type { SearchState } from './search-state.ts';

export const NEAREST_LIMIT = 3;

export interface FallbackCategory {
  id: string;
  name: string;
}

export interface DroppedUnitMessage {
  categoryName: string;
  unitName: string;
  categorySupplierCount: number;
}

export type Fallback =
  | { kind: 'unit-dropped'; state: SearchState; message: DroppedUnitMessage }
  | { kind: 'nearest-categories'; categories: FallbackCategory[] }
  | { kind: 'none' };

function wordsOf(text: string): Set<string> {
  return new Set(
    normalize(text.replace(/\p{Mn}/gu, ''))
      .split(/\s+/)
      .filter((word) => word !== ''),
  );
}

function sharedCount(a: Set<string>, b: Set<string>): number {
  return [...a].filter((word) => b.has(word)).length;
}

/** Up to 3 categories sharing words with the query, most shared first, ties by Hebrew name. */
export function nearestCategories(
  query: string,
  categories: FallbackCategory[],
): FallbackCategory[] {
  const words = wordsOf(query);
  return categories
    .map((category) => ({ category, shared: sharedCount(words, wordsOf(category.name)) }))
    .filter((entry) => entry.shared > 0)
    .sort((a, b) => b.shared - a.shared || a.category.name.localeCompare(b.category.name, 'he'))
    .slice(0, NEAREST_LIMIT)
    .map((entry) => entry.category);
}

function dropUnit(
  state: SearchState,
  suppliers: Supplier[],
  categories: FallbackCategory[],
): Fallback | null {
  if (state.cat === '' || state.unit === '') return null;
  const hasMatch = countByUnit(suppliers, state.cat).some(
    (e) => e.key === state.unit && e.count > 0,
  );
  if (hasMatch) return null;
  const unitName = countByUnit(suppliers).find((e) => e.key === state.unit)?.label ?? '';
  const categoryName = categories.find((c) => c.id === state.cat)?.name ?? '';
  const categorySupplierCount =
    countByCategory(suppliers).find((e) => e.key === state.cat)?.count ?? 0;
  return {
    kind: 'unit-dropped',
    state: { ...state, unit: '' },
    message: { categoryName, unitName, categorySupplierCount },
  };
}

/** What to offer when a search has no result: drop the unit, or suggest nearby categories. */
export function buildFallback(
  state: SearchState,
  suppliers: Supplier[],
  categories: FallbackCategory[],
): Fallback {
  const dropped = dropUnit(state, suppliers, categories);
  if (dropped) return dropped;
  const nearest = nearestCategories(state.q, categories);
  return nearest.length > 0
    ? { kind: 'nearest-categories', categories: nearest }
    : { kind: 'none' };
}
