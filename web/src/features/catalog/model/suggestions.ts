import type { Supplier } from '../../../catalog-model.ts';
import {
  identifierDigits,
  identifierMatches,
  identifierStartsWith,
  normalize,
} from '../../../catalog-search.ts';

export const SUGGESTION_LIMIT = 4;

export interface SuggestionCategory {
  id: string;
  name: string;
  parentId: string | null;
  synonyms: string[];
}

export interface CategorySuggestion {
  id: string;
  name: string;
  count: number;
}

export interface SupplierSuggestion {
  id: string;
  name: string;
  unit: string;
}

export interface UnitSuggestion {
  id: string;
  name: string;
}

export interface Suggestions {
  categories: CategorySuggestion[];
  suppliers: SupplierSuggestion[];
  units: UnitSuggestion[];
}

interface Candidate<T> {
  item: T;
  name: string;
  terms: string[];
}

/** 0 for a prefix match, 1 for a contains-match, null for no match. */
function rankOf(terms: string[], query: string): number | null {
  const normalized = terms.map(normalize).filter((term) => term !== '');
  if (normalized.some((term) => term.startsWith(query))) return 0;
  return normalized.some((term) => term.includes(query)) ? 1 : null;
}

function pick<T>(candidates: Candidate<T>[], query: string): T[] {
  const ranked: { item: T; name: string; rank: number }[] = [];
  for (const { item, name, terms } of candidates) {
    const rank = rankOf(terms, query);
    if (rank !== null) ranked.push({ item, name, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'he'));
  return ranked.slice(0, SUGGESTION_LIMIT).map((entry) => entry.item);
}

function activeCount(suppliers: Supplier[], categoryId: string): number {
  return suppliers.filter(
    (supplier) =>
      supplier.inactive === null &&
      supplier.memberships.some((m) =>
        m.categories.some((c) => c.categoryId === categoryId || c.parentCategoryId === categoryId),
      ),
  ).length;
}

function suggestCategories(
  query: string,
  suppliers: Supplier[],
  categories: SuggestionCategory[],
): CategorySuggestion[] {
  const candidates = categories.map((c) => ({
    item: c,
    name: c.name,
    terms: [c.name, ...c.synonyms],
  }));
  return pick(candidates, query).map((c) => ({
    id: c.id,
    name: c.name,
    count: activeCount(suppliers, c.id),
  }));
}

function unitNameOf(supplier: Supplier): string {
  return supplier.memberships.find((m) => m.unitId !== null)?.unit ?? '';
}

function suggestSuppliers(query: string, suppliers: Supplier[]): SupplierSuggestion[] {
  const candidates = suppliers.map((s) => ({
    item: { id: s.id, name: s.name, unit: unitNameOf(s) },
    name: s.name,
    terms: [s.name, ...s.aliases],
  }));
  return pick(candidates, query);
}

/** A typed number suggests the suppliers whose stored number holds it, start matches first. */
function suppliersByNumber(digits: string, suppliers: Supplier[]): SupplierSuggestion[] {
  const ranked = suppliers
    .filter((s) => identifierMatches(s.identifiers, digits))
    .map((s) => ({ s, rank: identifierStartsWith(s.identifiers, digits) ? 0 : 1 }));
  ranked.sort((a, b) => a.rank - b.rank || a.s.name.localeCompare(b.s.name, 'he'));
  return ranked
    .slice(0, SUGGESTION_LIMIT)
    .map(({ s }) => ({ id: s.id, name: s.name, unit: unitNameOf(s) }));
}

function suggestUnits(query: string, suppliers: Supplier[]): UnitSuggestion[] {
  const units = new Map<string, UnitSuggestion>();
  for (const supplier of suppliers) {
    for (const m of supplier.memberships) {
      if (m.unitId !== null && !units.has(m.unitId)) {
        units.set(m.unitId, { id: m.unitId, name: m.unit });
      }
    }
  }
  const candidates = [...units.values()].map((u) => ({ item: u, name: u.name, terms: [u.name] }));
  return pick(candidates, query);
}

/** Type-ahead suggestions in three groups, at most four items each. */
export function suggest(
  text: string,
  suppliers: Supplier[],
  categories: SuggestionCategory[],
): Suggestions {
  const query = normalize(text);
  if (query === '') return { categories: [], suppliers: [], units: [] };
  const digits = identifierDigits(text);
  if (digits !== null)
    return { categories: [], suppliers: suppliersByNumber(digits, suppliers), units: [] };
  return {
    categories: suggestCategories(query, suppliers, categories),
    suppliers: suggestSuppliers(query, suppliers),
    units: suggestUnits(query, suppliers),
  };
}
