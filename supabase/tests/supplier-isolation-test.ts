// A supplier account must get nothing from the staff side (supplier-portal spec, 7.5).
// Every table and every function a signed-in user can reach is listed here. A new one fails
// this test until it is classified, so no staff function reaches suppliers by accident.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { get, harnessOn, post } from '../functions/tests/api-support.ts';
import { SUPPLIER, UNIT_1, USERS, VERSION } from './access-fixture.ts';
import { PEOPLE, REQUEST, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

type Json = Record<string, unknown>;
type Expect = 'reject' | ((value: unknown) => void);

const NO_ACCESS = { admin: false, editor: false, member: false, manager: false };

function json(value: Json): string {
  return `'${JSON.stringify(value)}'::jsonb`;
}

// Relations a supplier may read, and what they may hold for the fixture's owner.
const READABLE: Record<string, (rows: Json[]) => void> = {
  org_units: () => undefined, // unit names, shown on the municipality's site too
  // An owner sees the links of their own supplier (#409): theirs and the waiting colleague's.
  supplier_accounts: (rows) => {
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.supplier_id === SUPPLIER));
  },
  portal_people: (rows) => {
    assert.equal(rows.length, 1);
  },
  threshold_coverage: (rows) => {
    assert.equal(rows[0]?.covered_until, null);
  },
};

const REJECT = new Set([
  'assistant_quota()',
  'identifier_lookup_input(uuid)',
  'import_identifier_candidates(jsonb)',
  'import_pool_contacts(jsonb)',
  'import_pool_registry(jsonb)',
  'import_venue_specs(jsonb)',
  'import_batch_candidates(uuid)',
  'promote_import_row(bigint)',
  'merge_suppliers(uuid,uuid)',
  'record_threshold(numeric,date,text)',
  'registry_check_input(uuid)',
  'route_check_preview_input(jsonb,date)',
]);

// Calls that need real arguments: with nulls they would fail on input before the access check.
const CALLS: Record<string, [string, Expect]> = {
  'calculate_thresholds(numeric)': ['100', () => undefined], // arithmetic on public amounts
  'my_access()': [
    '',
    (v) => {
      assert.deepEqual(v, NO_ACCESS);
    },
  ],
  'rename_supplier(jsonb)': [json({ supplier_id: SUPPLIER, display_name: 'שם אחר' }), 'reject'],
  'replace_supplier_contact(jsonb)': [
    json({ supplier_id: SUPPLIER, kind: 'phone', value: '0527654321' }),
    'reject',
  ],
  'route_check_input(uuid,date)': [`'${REQUEST}', null`, 'reject'],
};

// The api routes that replaced the old functions (#299): a refusal, or nothing for a supplier.
const ANY = '00000000-0000-4000-8000-000000000001';
const ROUTES: [string, unknown, Expect][] = [
  ['GET /overview/home', null, 'reject'],
  [
    'GET /overview/admin',
    null,
    (v) => {
      assert.deepEqual(v, {});
    },
  ],
  ['GET /admin-queues/addresses', null, 'reject'],
  ['GET /admin-queues/load-control', null, 'reject'],
  ['GET /admin-queues/error-cases', null, 'reject'],
  ['GET /registries/reviews', null, 'reject'],
  ['/registries/review', { version: VERSION }, 'reject'],
  ['/overview/search', { query: 'ספק' }, 'reject'],
  [
    '/catalog/snapshot',
    {},
    (v) => {
      assert.deepEqual(Object.keys(v as Json).sort(), ['access', 'user_id', 'version']);
    },
  ],
  ['/admin-queues/identifier-candidates/decide', { candidate: ANY, accept: true }, 'reject'],
  [
    '/admin-queues/threshold-proposals/decide',
    { proposal: ANY, approve: true, note: null },
    'reject',
  ],
  ['/access/profiles/decide', { user: PEOPLE.owner, decision: 'active', note: null }, 'reject'],
  ['/access/grants/revoke', { grant: ANY }, 'reject'],
  ['/access/profiles/approve', { user: PEOPLE.owner, role: 'viewer', unit: UNIT_1 }, 'reject'],
  [
    '/access/changes/request',
    { change_kind: 'details', why: 'סיבה טובה מאוד', new_details: { first_name: 'x' } },
    'reject',
  ],
  ['/registries/memberships/decide', { membership: ANY, approve: true }, 'reject'],
  ['/identifiers/kinds/suggest', {}, 'reject'],
  ['/identifiers/kinds/decide', { target: ANY, accept: true }, 'reject'],
  ['/usage/summary', { from_day: '2026-01-01', to_day: '2026-01-02' }, 'reject'],
  ['/usage/telemetry', { events: [{ name: 'LCP', value: 1 }] }, 'reject'],
  // Suppliers report usage like staff; the server stores their role only.
  [
    '/usage/events',
    {
      events: [
        {
          visit_id: '70000000-0000-0000-0000-000000000001',
          kind: 'visit_start',
          screen: 'supplier-area',
          device: 'mobile',
        },
      ],
    },
    (v) => {
      assert.equal(v, null);
    },
  ],
  ['/suppliers/status', { supplier: SUPPLIER, active: true }, 'reject'],
  [
    '/suppliers/check-change',
    { change: { supplier_id: SUPPLIER, kind: 'rename', value: 'x' } },
    'reject',
  ],
  ['/suppliers/decide-change', { request: ANY, approve: true, note: null }, 'reject'],
  [
    '/suppliers/detail',
    { supplier: SUPPLIER },
    (v) => {
      assert.deepEqual(v, { audit: null, contacts: [], identifiers: [] });
    },
  ],
  ['/suppliers/save-membership', { supplier_id: SUPPLIER, registry_version_id: VERSION }, 'reject'],
  ['GET /supplier-accounts/link-queue', null, 'reject'],
  ['GET /supplier-accounts/documents/queue', null, 'reject'],
  ['/supplier-accounts/area', { supplier: SUPPLIER }, 'reject'],
  ['/supplier-accounts/invite', { supplier: SUPPLIER, email: 'office@example.co.il' }, 'reject'],
  // The fixture's waiting link and the owner's own link (supplier-account-fixture.ts).
  [
    '/supplier-accounts/decide',
    { account: '4f000000-0000-4000-8000-000000000003', approve: true, note: null },
    'reject',
  ],
  [
    '/supplier-accounts/revoke',
    { account: '4f000000-0000-4000-8000-000000000001', note: 'סיבה' },
    'reject',
  ],
  [
    '/supplier-accounts/documents/decide',
    { document: ANY, approve: true, note: null, correctedUntil: null },
    'reject',
  ],
  ['/imports/excel/stage', { batch: { batch_id: ANY } }, 'reject'],
  ['/imports/excel/decide', { decisions: [] }, 'reject'],
  ['/imports/excel/apply', { batch: ANY }, 'reject'],
  ['/suppliers/cancel-change', { request: ANY }, 'reject'],
  // The supplier side (#487): the caller's own links and own supplier only, and no other
  // supplier's request, invite, link, approach or answer.
  [
    'GET /portal/me',
    null,
    (v) => {
      assert.equal(((v as Json).accounts as Json[]).length, 1);
    },
  ],
  [
    '/portal/changes',
    { supplier_id: SUPPLIER },
    (v) => {
      assert.deepEqual(v, []);
    },
  ],
  [
    '/portal/documents',
    { supplier_id: SUPPLIER },
    (v) => {
      assert.deepEqual((v as Json).documents, []);
    },
  ],
  [
    '/portal/members',
    { supplier_id: SUPPLIER },
    (v) => {
      assert.equal(((v as Json).members as Json[]).length, 1);
    },
  ],
  [
    '/portal/supplier',
    { supplier_id: SUPPLIER },
    (v) => {
      assert.equal((v as Json).name, 'ספק');
    },
  ],
  [
    '/portal/approaches',
    { supplier_id: SUPPLIER },
    (v) => {
      assert.deepEqual(v, []);
    },
  ],
  ['/portal/link-request', { supplier_id: ANY }, 'reject'],
  ['/portal/find-supplier', { scheme: 'company', value: '1' }, 'reject'],
  ['/portal/invites/accept', { invite_id: ANY }, 'reject'],
  ['/portal/changes/cancel', { request_id: ANY }, 'reject'],
  ['/portal/changes/propose', { supplier_id: ANY, kind: 'rename', value: 'x' }, 'reject'],
  ['/portal/documents/save', { supplier_id: ANY, kind: 'insurance' }, 'reject'],
  ['/portal/members/invite', { supplier_id: ANY, email: 'a@example.co.il' }, 'reject'],
  ['/portal/members/cancel-invite', { invite_id: ANY }, 'reject'],
  ['/portal/members/remove', { account_id: ANY }, 'reject'],
  [
    '/portal/approaches/answer',
    { approach_id: ANY, answer: 'declined', decline_reason: 'too_short' },
    'reject',
  ],
  ['/portal/approaches/withdraw', { response_id: ANY }, 'reject'],
];

const RELATIONS = `select c.relname as name from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
  order by 1`;

const FUNCTIONS = `select replace(p.oid::regprocedure::text, 'public.', '') as signature,
    p.proname as name,
    (select string_agg(format('null::%s', format_type(t, null)), ', ')
      from unnest(p.proargtypes::oid[]) t) as nulls
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
    and p.prorettype <> 'trigger'::regtype
    and has_function_privilege('authenticated', p.oid, 'execute')
  order by 1`;

describe('a supplier account and the staff side', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('reads no staff table or view', async () => {
    const { rows } = await db.query<{ name: string }>(RELATIONS);
    await as(db, PEOPLE.owner, async () => {
      for (const { name } of rows) {
        const read = await db.query<Json>(`select * from public.${name}`).then(
          (r) => r.rows,
          () => [],
        );
        const check = READABLE[name];
        if (check) check(read);
        else assert.equal(read.length, 0, `${name} returned rows to a supplier`);
      }
    });
  });

  it('classifies every function a signed-in user can call', async () => {
    const { rows } = await db.query<{ signature: string }>(FUNCTIONS);
    const known = new Set([...REJECT, ...Object.keys(CALLS)]);
    const unknown = rows.map((r) => r.signature).filter((s) => !known.has(s));
    assert.deepEqual(unknown, [], 'add each new function to this test');
  });

  it('gets a refusal or nothing from every staff function', async () => {
    const { rows } = await db.query<{ signature: string; name: string; nulls: string | null }>(
      FUNCTIONS,
    );
    await as(db, PEOPLE.owner, async () => {
      for (const { signature, name, nulls } of rows) {
        const [args, expect] = CALLS[signature] ?? [nulls ?? '', 'reject'];
        const call = db.query<{ v: unknown }>(`select public.${name}(${args}) as v`);
        if (expect === 'reject') await assert.rejects(call, Error, signature);
        else expect((await call).rows[0]?.v);
      }
    });
  });

  it('gets a refusal, nothing, or only its own supplier from the routes', async () => {
    const api = await harnessOn(db);
    for (const [route, body, expect] of ROUTES) {
      const path = route.replace(/^GET /u, '');
      const call =
        path === route ? post(api, PEOPLE.owner, { path, body }) : get(api, PEOPLE.owner, path);
      if (expect === 'reject') await assert.rejects(call, Error, route);
      else expect(await call);
    }
  });

  it('still lets staff use what the supplier is refused', async () => {
    await as(db, USERS.admin, async () => {
      const { rows } = await db.query<{ v: Json }>('select public.my_access() as v');
      assert.equal(rows[0]?.v.admin, true);
    });
  });
});
