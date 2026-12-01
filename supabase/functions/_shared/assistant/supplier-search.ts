import { normalize } from './normalize.ts';

export const MAX_RESULTS = 10;

export interface SupplierHit {
  readonly id: string;
  readonly name: string;
  readonly categories: string[];
  readonly registries: string[];
  readonly page: string;
}

type Row = unknown[];

interface Lookups {
  readonly registryName: Map<string, string>;
  readonly categoryName: Map<string, string>;
  readonly versionRegistry: Map<string, string>;
  readonly fieldCats: Map<string, string[]>;
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter((row): row is Row => Array.isArray(row)) : [];
}

function labels(table: Row[]): Map<string, string> {
  return new Map(table.map((row) => [String(row[0]), String(row[1])]));
}

function lookups(catalog: Record<string, unknown>): Lookups {
  const fieldCats = new Map<string, string[]>();
  for (const [field, category] of rows(catalog.fieldCategories)) {
    fieldCats.set(String(field), [...(fieldCats.get(String(field)) ?? []), String(category)]);
  }
  return {
    registryName: labels(rows(catalog.registries)),
    categoryName: labels(rows(catalog.categories)),
    versionRegistry: labels(rows(catalog.versions)),
    fieldCats,
  };
}

function describe(row: Row, look: Lookups): { value: SupplierHit; text: string } {
  const id = String(row[0]);
  const name = String(row[1]);
  const former = rows(row[7]).map((n) => (typeof n[0] === 'string' ? n[0] : ''));
  const registries = new Set<string>();
  const categories = new Set<string>();
  for (const m of rows(row[8])) {
    const registry = look.versionRegistry.get(String(m[0]));
    const registryName = registry ? look.registryName.get(registry) : undefined;
    if (registryName) registries.add(registryName);
    for (const cat of look.fieldCats.get(String(m[1])) ?? []) {
      const label = look.categoryName.get(cat);
      if (label) categories.add(label);
    }
  }
  const value: SupplierHit = {
    id,
    name,
    categories: [...categories],
    registries: [...registries],
    page: `#/supplier/${id}`,
  };
  return { value, text: normalize([name, ...former, ...categories, ...registries].join(' | ')) };
}

const LABEL = /^(?:ח\W?פ|ע\W?ר|ע\W?מ|עוסק\s+מורשה|מספר)\W*/u;
const MIN_DIGITS = 4;
const digitsOf = (value: string) => value.replace(/\D/g, '').replace(/^0+/, '');

/** The digits of a company, nonprofit or VAT dealer number, whole or partial; else null. */
export function numberQuery(query: string): string | null {
  const text = query.trim().replace(LABEL, '');
  if (!/^[\d\s\-–./]+$/u.test(text)) return null;
  const digits = digitsOf(text);
  return digits.length >= MIN_DIGITS ? digits : null;
}

/** Each supplier's stored numbers by its position; `identifiers` rows are [supplierAt, value]. */
function numbersByRow(catalog: Record<string, unknown>): Map<number, string[]> {
  const numbers = new Map<number, string[]>();
  for (const [at, value] of rows(catalog.identifiers)) {
    if (typeof at !== 'number' || typeof value !== 'string') continue;
    numbers.set(at, [...(numbers.get(at) ?? []), digitsOf(value)]);
  }
  return numbers;
}

function holds(numbers: string[] | undefined, digits: string | null): boolean {
  return digits !== null && (numbers ?? []).some((n) => n.includes(digits));
}

/** Filter the compact catalog rows in one pass, by name or number; at most MAX_RESULTS. */
export function searchSuppliers(snapshot: unknown, query: string): SupplierHit[] {
  const needle = normalize(query);
  const digits = numberQuery(query);
  const catalog = (snapshot as { catalog?: unknown } | null)?.catalog;
  if (needle === '' || typeof catalog !== 'object' || catalog === null) return [];
  const record = catalog as Record<string, unknown>;
  const look = lookups(record);
  const numbers = numbersByRow(record);
  const hits: SupplierHit[] = [];
  for (const [at, row] of rows(record.suppliers).entries()) {
    const found = describe(row, look);
    const byNumber = holds(numbers.get(at), digits);
    if (byNumber || found.text.includes(needle)) hits.push(found.value);
    if (hits.length >= MAX_RESULTS) break;
  }
  return hits;
}
