import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import {
  ACCESS_FIXTURE,
  REGISTRY,
  SUPPLIER,
  UNIT_1,
  UNIT_2,
  USERS,
  VERSION,
} from '../../tests/access-fixture.ts';
import { parity } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';

// home_overview, admin_overview and record_search against the overview routes (#344), for every
// role. Each old call runs in a transaction that is rolled back; the route then runs from the
// same state and must answer and leave the same (server-layer guide, section 4). Deleted with
// the old functions after the site and the bot switch.

const FIELD = '32000000-0000-0000-0000-000000000003';
const OPEN_REGISTRY = '32000000-0000-0000-0000-000000000004';
const OPEN_VERSION = '32000000-0000-0000-0000-000000000005';
const OPEN_FIELD = '32000000-0000-0000-0000-000000000006';
const SECOND = '42000000-0000-0000-0000-000000000002';
const THIRD = '42000000-0000-0000-0000-000000000003';
const HIDDEN = '42000000-0000-0000-0000-000000000004';
const OTHER_PENDING = '10000000-0000-0000-0000-000000000099';

const FIXTURE = `
  update public.registry_versions set valid_until = '2020-01-31' where id = '${VERSION}';
  insert into public.registries (id, name) values ('${OPEN_REGISTRY}', 'מאגר פתוח');
  insert into public.registry_versions (id, registry_id, valid_until)
    values ('${OPEN_VERSION}', '${OPEN_REGISTRY}', '2099-12-31');
  insert into public.registry_fields (id, registry_id, source_text)
    values ('${FIELD}', '${REGISTRY}', 'תכנון'), ('${OPEN_FIELD}', '${OPEN_REGISTRY}', 'תכנון');
  insert into public.suppliers (id, display_name) values ('${SECOND}', 'שני'),
    ('${THIRD}', 'שלישי'), ('${HIDDEN}', 'יועץ פרטי');
  insert into public.supplier_identifiers (supplier_id, scheme, value, review_status) values
    ('${SECOND}', 'company', '512345670', 'verified'),
    ('${HIDDEN}', 'personal_id', '000000018', 'verified');
  insert into public.memberships (supplier_id, registry_version_id, registry_field_id,
    registered_until, review_status) values
    ('${SUPPLIER}', '${VERSION}', '${FIELD}', null, 'verified'),
    ('${SECOND}', '${VERSION}', '${FIELD}', '2099-01-01', 'needs_review'),
    ('${THIRD}', '${OPEN_VERSION}', '${OPEN_FIELD}', '2020-06-30', 'needs_review'),
    ('${HIDDEN}', '${OPEN_VERSION}', '${OPEN_FIELD}', null, 'rejected');
  insert into public.engagement_requests (unit_id, subject, subject_key, estimated_value,
    value_includes_vat, status) values
    ('${UNIT_1}', 'ייעוץ', 'ייעוץ', 1000, true, 'draft'),
    ('${UNIT_2}', 'תכנון', 'תכנון', 2000, true, 'submitted');
  insert into auth.users (id) values ('${OTHER_PENDING}');
  insert into public.profiles (user_id, first_name, last_name, email, job_title, unit_id,
    purpose) values ('${OTHER_PENDING}', 'א', 'ב', 'x@test', 'רכז', '${UNIT_2}', 'צריך גישה');
  insert into public.identifier_candidates (supplier_id, scheme, value, source, searched_name)
    values ('${SUPPLIER}', 'company', '512345679', 'companies_registrar', 'ספק');
  insert into private.search_terms (term, day, hits) values
    ('הדרכה', private.israel_today(), 5), ('תכנון', private.israel_today() - 3, 3),
    ('ייעוץ', private.israel_today(), 2), ('ישן', private.israel_today() - 40, 9);
`;

const TERMS = 'select term, day::text, hits from private.search_terms';

describe('overview routes match the SQL functions', () => {
  let h: Harness;
  let check: ReturnType<typeof parity>;
  before(async () => {
    h = await harness(ACCESS_FIXTURE + FIXTURE);
    check = parity(h, [TERMS], '/overview');
  });
  after(async () => {
    await h.close();
  });

  it('gives every role the same home counts', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const before = await check.old(user, 'select public.home_overview() as v', []);
      const after = await check.route(user, '/home');
      assert.deepEqual(after, before, role);
    }
    const viewer = await check.route(USERS.viewer, '/home');
    const home = viewer.answer as Record<string, unknown>;
    assert.equal(home.suppliers_identified, 2, 'a viewer counts numbers it cannot see');
    assert.equal(home.my_open_requests, 1);
    assert.deepEqual(home.popular_searches, [
      { term: 'הדרכה', count: 5 },
      { term: 'תכנון', count: 3 },
    ]);
  });

  it('gives every role the same admin counters', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const before = await check.old(user, 'select public.admin_overview() as v', []);
      const after = await check.route(user, '/admin');
      assert.deepEqual(after, before, role);
    }
    const manager = await check.route(USERS.manager, '/admin');
    assert.deepEqual(manager.answer, { users_pending: 1 });
  });

  it('logs a search word the same way for every role', async () => {
    const words = ['  הדרכה ', 'Legal   Advice', 'א', '0521234567', 'x'.repeat(41)];
    for (const [role, user] of Object.entries(USERS)) {
      for (const query of words) {
        const before = await check.old(
          user,
          "select 'ok' as v from (select public.record_search($1)) x",
          [query],
        );
        const after = await check.route(user, '/search', { query });
        assert.deepEqual(after, before, `${role}: ${query}`);
        await h.pg.exec(`delete from private.search_terms where term = 'legal advice';
          update private.search_terms set hits = 5 where term = 'הדרכה'`);
      }
    }
  });

  it('refuses a caller without a token', async () => {
    for (const path of ['/overview/home', '/overview/admin']) {
      const response = await h.request(path);
      assert.equal(response.status, 401, path);
    }
  });
});
