import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { ACCESS_FIXTURE, REGISTRY, SUPPLIER, USERS, VERSION } from '../../tests/access-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-catalog');

// POST /catalog/snapshot (#344) for every role, against what the dropped catalog_snapshot
// answered: the same access, version and catalog rows, and the same `unchanged` answer for a
// cached version (recorded()). Rows made by the migrations (units, categories) get new random
// ids in every database, and lists are ordered by id, so the answers are compared with those
// ids blanked and every list sorted.

/** The value with every list sorted, inner lists first, and random ids blanked. */
function sorted(value: unknown): unknown {
  return sortedLists(JSON.parse(JSON.stringify(value).replace(/"id-\d+"/gu, '"id"')));
}
function sortedLists(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(sortedLists);
    return items.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sortedLists(item)]));
}

const DOC = '33000000-0000-0000-0000-000000000001';
const FIELD = '33000000-0000-0000-0000-000000000002';
const HIDDEN_FIELD = '33000000-0000-0000-0000-000000000003';
const OPEN_REGISTRY = '33000000-0000-0000-0000-000000000004';
const OPEN_VERSION = '33000000-0000-0000-0000-000000000005';
const PARENT = '33000000-0000-0000-0000-000000000006';
const CHILD = '33000000-0000-0000-0000-000000000007';
const OLD = '33000000-0000-0000-0000-000000000008';
const SECOND = '43000000-0000-0000-0000-000000000002';
const CLOSED = '43000000-0000-0000-0000-000000000003';
const MERGED = '43000000-0000-0000-0000-000000000004';
const PERSON = '43000000-0000-0000-0000-000000000005';
const HALL = '43000000-0000-0000-0000-000000000006';

const FIXTURE = `
  insert into public.source_documents (id, url) values ('${DOC}', 'https://example.test/a.pdf');
  update public.registry_versions set source_document_id = '${DOC}', valid_from = '2025-01-01',
    valid_until = '2027-12-31' where id = '${VERSION}';
  insert into public.registries (id, name) values ('${OPEN_REGISTRY}', 'מאגר בלי יחידה');
  insert into public.registry_versions (id, registry_id) values ('${OPEN_VERSION}', '${OPEN_REGISTRY}');
  insert into public.registry_fields (id, registry_id, source_text) values
    ('${FIELD}', '${REGISTRY}', 'תכנון'), ('${HIDDEN_FIELD}', '${OPEN_REGISTRY}', 'אחר');
  insert into public.categories (id, name) values ('${PARENT}', 'תכנון עירוני');
  insert into public.categories (id, name, parent_id) values ('${CHILD}', 'תנועה', '${PARENT}');
  insert into public.categories (id, name, active) values ('${OLD}', 'ישן', false);
  insert into public.registry_field_categories (registry_field_id, category_id) values
    ('${FIELD}', '${CHILD}'), ('${FIELD}', '${PARENT}');
  insert into public.suppliers (id, display_name, entity_kind, website, note) values
    ('${SECOND}', 'שני בע"מ', 'company', 'https://second.test', 'הערה');
  insert into public.suppliers (id, display_name, status, status_reason, status_source,
    status_changed_on) values ('${CLOSED}', 'סגור', 'inactive', 'נסגר', 'manual', '2026-01-02');
  insert into public.suppliers (id, display_name, status, merged_into_id)
    values ('${MERGED}', 'אוחד', 'merged', '${SECOND}');
  insert into public.suppliers (id, display_name, entity_kind) values
    ('${PERSON}', 'יועץ פרטי', 'sole_trader'), ('${HALL}', 'אולם', 'company');
  insert into public.supplier_names (supplier_id, name, kind, source_document_id) values
    ('${SECOND}', 'שני בע"מ', 'as_published', '${DOC}'),
    ('${SECOND}', 'שני ישן', 'former_name', null);
  insert into public.memberships (supplier_id, registry_version_id, registry_field_id,
    name_as_published, source_page, registered_from, registered_until, dates_source,
    review_status) values
    ('${SECOND}', '${VERSION}', '${FIELD}', 'שני בע"מ', 3, '2025-02-01', '2027-01-31',
      'registry_document', 'verified'),
    ('${PERSON}', '${VERSION}', '${FIELD}', 'שם אחר', null, null, null, 'unknown', 'needs_review'),
    ('${HALL}', '${OPEN_VERSION}', '${HIDDEN_FIELD}', null, 1, null, null, 'unknown', 'verified'),
    ('${CLOSED}', '${VERSION}', '${FIELD}', 'סגור', null, null, null, 'unknown', 'rejected');
  insert into public.supplier_identifiers (supplier_id, scheme, value, review_status) values
    ('${SECOND}', 'company', '512345670', 'verified'),
    ('${PERSON}', 'personal_id', '000000018', 'verified'),
    ('${HALL}', 'company', '512345688', 'needs_review'),
    ('${CLOSED}', 'company', '512345696', 'rejected');
  insert into public.identifier_candidates (supplier_id, scheme, value, source, searched_name)
    values ('${CLOSED}', 'company', '512345704', 'companies_registrar', 'סגור');
  insert into public.supplier_contacts (supplier_id, kind, value) values
    ('${SECOND}', 'phone', '02-1111111'), ('${SECOND}', 'email', 'a@second.test'),
    ('${SECOND}', 'phone', '02-2222222');
  insert into public.supplier_contacts (supplier_id, kind, value, status) values
    ('${HALL}', 'phone', '02-3333333', 'outdated');
  insert into public.venue_specs (supplier_id, capacity, capacity_text, hall_size, survey_year)
    values ('${HALL}', 300, 'עד 300', '20x30', 2025);
`;

describe('catalog route answers as catalog_snapshot did', () => {
  let h: Harness;
  let check: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(ACCESS_FIXTURE + FIXTURE);
    check = recorded('api-catalog', parity(h, [], '/catalog'));
  });
  after(async () => {
    await h.close();
  });

  it('answers every role the same', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const before = await check.old(user, 'select public.catalog_snapshot() as v', []);
      const after = await check.route(user, '/snapshot', {});
      assert.deepEqual(sorted(after.answer), sorted(before.answer), role);
    }
    const admin = await check.route(USERS.admin, '/snapshot', {});
    const catalog = (admin.answer as { catalog: { suppliers: unknown[][] } }).catalog;
    assert.equal(catalog.suppliers.length, 5, 'every supplier but the merged one');
    assert.ok(catalog.suppliers.some((row) => row[0] === SUPPLIER));
  });

  it('answers `unchanged` for the version the browser holds, and rows for another', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const first = await check.route(user, '/snapshot', { known_version: null });
      const known = (first.answer as { version: string }).version;
      for (const version of [known, 'stale']) {
        const sql = 'select public.catalog_snapshot($1) as v';
        const before = await check.old(user, sql, [version]);
        const after = await check.route(user, '/snapshot', { known_version: version });
        assert.deepEqual(sorted(after.answer), sorted(before.answer), `${role}: ${version}`);
      }
    }
  });

  it('refuses an unknown field', async () => {
    const after = await check.route(USERS.admin, '/snapshot', { other: 1 });
    assert.equal(typeof after.answer, 'string');
  });
});
