// The catalog in the compact shape the site caches (private.catalog_rows before #344): each
// row is an array, and a row names another by its position in that list. Pure: the rows come
// from queries.ts, already ordered by id and limited by RLS.

type Row = Record<string, unknown>;
type Json = unknown;

export interface CatalogRows {
  readonly registries: readonly Row[];
  readonly versions: readonly Row[];
  readonly fields: readonly Row[];
  readonly categories: readonly Row[];
  readonly fieldCategories: readonly Row[];
  readonly units: readonly Row[];
  readonly documents: readonly Row[];
  readonly suppliers: readonly Row[];
  readonly names: readonly Row[];
  readonly memberships: readonly Row[];
  readonly identifiers: readonly Row[];
  readonly candidates: readonly Row[];
  readonly venues: readonly Row[];
  readonly contacts: readonly Row[];
}

/** id -> position in the list. */
function positions(rows: readonly Row[]): Map<unknown, number> {
  return new Map(rows.map((row, at) => [row.id, at]));
}

function groupBy(rows: readonly Row[], key: string): Map<unknown, Row[]> {
  const groups = new Map<unknown, Row[]>();
  for (const row of rows) {
    const list = groups.get(row[key]);
    if (list) list.push(row);
    else groups.set(row[key], [row]);
  }
  return groups;
}

const unless = (value: unknown, empty: string) => (value === empty ? null : value);
const at = (map: Map<unknown, number>, id: unknown) => map.get(id) ?? null;
/** 0 stands for "same as the supplier's display name". */
const sameName = (name: unknown, display: unknown) => (name === display ? 0 : name);

interface Positions {
  readonly registry: Map<unknown, number>;
  readonly version: Map<unknown, number>;
  readonly field: Map<unknown, number>;
  readonly document: Map<unknown, number>;
}

function tables(rows: CatalogRows, p: Positions) {
  return {
    registries: rows.registries.map((r) => [r.id, r.name, r.owner_unit_id, r.status]),
    versions: rows.versions.map((v) => [
      v.id,
      at(p.registry, v.registry_id),
      at(p.document, v.source_document_id),
      v.valid_from,
      v.valid_until,
    ]),
    fields: rows.fields.map((f) => [f.id, at(p.registry, f.registry_id), f.source_text]),
    categories: rows.categories.map((c) => [c.id, c.name, c.parent_id]),
    fieldCategories: rows.fieldCategories.map((f) => [f.registry_field_id, f.category_id]),
    units: rows.units.map((u) => [u.id, u.name]),
    documents: rows.documents.map((d) => [d.id, d.url]),
  };
}

function nameRow(n: Row, display: unknown, p: Positions): Json {
  return [
    sameName(n.name, display),
    unless(n.kind, 'as_published'),
    at(p.document, n.source_document_id),
  ];
}

/** A registration whose registry version the caller cannot see is left out. */
function membershipRow(m: Row, display: unknown, p: Positions): Json {
  const version = p.version.get(m.registry_version_id);
  if (version === undefined) return null;
  return [
    version,
    at(p.field, m.registry_field_id),
    sameName(m.name_as_published, display),
    m.source_page,
    m.registered_from,
    m.registered_until,
    m.engagement_started_on,
    unless(m.dates_source, 'unknown'),
    unless(m.review_status, 'needs_review'),
  ];
}

function venueRow(v: Row | undefined): Json {
  if (!v) return null;
  const keys = ['capacity', 'capacity_text', 'hall_size', 'stage_size', 'screen', 'sound'];
  return [...keys.map((key) => v[key]), v.lighting, v.survey_year];
}

interface Hung {
  readonly names: Map<unknown, Row[]>;
  readonly memberships: Map<unknown, Row[]>;
  readonly identifiers: Map<unknown, Row[]>;
  readonly contacts: Map<unknown, Row[]>;
  readonly venues: Map<unknown, Row[]>;
  readonly candidates: Set<unknown>;
}

function numberState(s: Row, hung: Hung): string | null {
  const numbers = hung.identifiers.get(s.id) ?? [];
  if (numbers.some((i) => i.review_status === 'verified')) return 'verified';
  return numbers.length > 0 || hung.candidates.has(s.id) ? 'pending' : null;
}

function supplierRow(s: Row, hung: Hung, p: Positions): Json {
  const display = s.display_name;
  const names = (hung.names.get(s.id) ?? []).map((n) => nameRow(n, display, p));
  const memberships = (hung.memberships.get(s.id) ?? [])
    .map((m) => membershipRow(m, display, p))
    .filter((m) => m !== null);
  const inactive = s.status === 'inactive';
  return [
    s.id,
    display,
    unless(s.entity_kind, 'unknown'),
    unless(s.status, 'active'),
    s.website,
    unless(s.review_status, 'needs_review'),
    s.note,
    names,
    memberships,
    (hung.contacts.get(s.id) ?? []).map((c) => c.kind),
    numberState(s, hung),
    inactive ? [s.status_reason, s.status_source, s.status_changed_on] : null,
    venueRow(hung.venues.get(s.id)?.[0]),
  ];
}

/** [supplier position, number] for each stored number except a private person's ID. */
function numbers(rows: CatalogRows): Json[] {
  const supplierAt = positions(rows.suppliers);
  const found: [number, string][] = [];
  for (const i of rows.identifiers) {
    const position = supplierAt.get(i.supplier_id);
    if (position !== undefined && i.scheme !== 'personal_id')
      found.push([position, String(i.value)]);
  }
  return found.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
}

export function buildCatalog(rows: CatalogRows): Record<string, Json> {
  const p: Positions = {
    registry: positions(rows.registries),
    version: positions(rows.versions),
    field: positions(rows.fields),
    document: positions(rows.documents),
  };
  const hung: Hung = {
    names: groupBy(rows.names, 'supplier_id'),
    memberships: groupBy(rows.memberships, 'supplier_id'),
    identifiers: groupBy(rows.identifiers, 'supplier_id'),
    contacts: groupBy(rows.contacts, 'supplier_id'),
    venues: groupBy(rows.venues, 'supplier_id'),
    candidates: new Set(rows.candidates.map((c) => c.supplier_id)),
  };
  return {
    suppliers: rows.suppliers.map((s) => supplierRow(s, hung, p)),
    ...tables(rows, p),
    identifiers: numbers(rows),
  };
}
