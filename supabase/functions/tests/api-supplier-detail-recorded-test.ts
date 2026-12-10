import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { ACCESS_FIXTURE, REGISTRY, SUPPLIER, USERS, VERSION } from '../../tests/access-fixture.ts';
import { compact, type Outcome } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { recording, stable, replayDay } from './golden-support.ts';

replayDay('api-supplier-detail');

// The supplier page and membership routes for every role, against what the dropped
// supplier_detail and save_supplier_membership answered and left in the same state
// (golden-support.ts, recording(); each old call ran in a transaction that was rolled back).

const g = recording('api-supplier-detail');

const STATUS_CODE: Record<number, string> = {
  400: '22023',
  403: '42501',
  404: 'P0002',
  409: '23505',
};
const FIELD = '31000000-0000-0000-0000-000000000001';
const OPEN_REGISTRY = '31000000-0000-0000-0000-000000000002';
const OPEN_VERSION = '31000000-0000-0000-0000-000000000003';
const OPEN_FIELD = '31000000-0000-0000-0000-000000000004';
const RETIRED = '41000000-0000-0000-0000-0000000000d1';
const OTHER = '41000000-0000-0000-0000-0000000000d2';
const ADDRESS = '42000000-0000-0000-0000-0000000000d1';
const MISSING = '41000000-0000-0000-0000-0000000000ff';

const FIXTURE = `
  insert into public.registry_fields (id, registry_id, source_text) values
    ('${FIELD}', '${REGISTRY}', 'תחום');
  insert into public.registries (id, name) values ('${OPEN_REGISTRY}', 'מאגר בלי יחידה');
  insert into public.registry_versions (id, registry_id) values ('${OPEN_VERSION}', '${OPEN_REGISTRY}');
  insert into public.registry_fields (id, registry_id, source_text) values
    ('${OPEN_FIELD}', '${OPEN_REGISTRY}', 'תחום פתוח');
  insert into public.suppliers (id, display_name, status, status_reason, status_changed_on)
    values ('${RETIRED}', 'ספק שנסגר', 'inactive', 'סגר', '2026-01-01');
  insert into public.suppliers (id, display_name) values ('${OTHER}', 'ספק אחר');
  insert into public.supplier_identifiers (supplier_id, scheme, value) values
    ('${OTHER}', 'nonprofit', '580000001');
  insert into public.supplier_contacts (id, supplier_id, kind, value) values
    ('${ADDRESS}', '${SUPPLIER}', 'address', 'יפו 1, ירושלים');
  insert into public.supplier_contacts (supplier_id, kind, value, status) values
    ('${SUPPLIER}', 'phone', '02-0000000', 'outdated');
  insert into public.address_checks (contact_id, checked_value, result, map_label) values
    ('${ADDRESS}', 'יפו 1, ירושלים', 'found', 'יפו 1');
  insert into public.memberships (supplier_id, registry_version_id, registry_field_id) values
    ('${SUPPLIER}', '${VERSION}', '${FIELD}');
`;

const pool = { registry_version_id: VERSION, registry_field_id: FIELD };
const MEMBERSHIPS: [string, Record<string, string>][] = [
  ['new supplier', { ...pool, display_name: ' יועץ חדש ', entity_kind: '', phone: '02-1111111' }],
  [
    'new with number',
    {
      ...pool,
      display_name: 'עמותת עזרה',
      identifier: ' 580000002 ',
      identifier_scheme: 'nonprofit',
    },
  ],
  [
    'number held',
    { ...pool, display_name: 'עוד ספק', identifier: '580000001', identifier_scheme: 'nonprofit' },
  ],
  [
    'own number',
    { ...pool, supplier_id: SUPPLIER, identifier: '512345678', identifier_scheme: 'company' },
  ],
  ['number without scheme', { ...pool, display_name: 'ספק', identifier: '123' }],
  [
    'personal scheme',
    { ...pool, display_name: 'ספק', identifier: '1', identifier_scheme: 'personal_id' },
  ],
  [
    'chosen with dates',
    {
      ...pool,
      supplier_id: OTHER,
      registered_from: '2026-01-01',
      registered_until: '2027-01-01',
      email: 'a@b.co.il',
    },
  ],
  ['chosen again', { ...pool, supplier_id: OTHER }],
  ['inactive supplier', { ...pool, supplier_id: RETIRED }],
  ['unknown supplier', { ...pool, supplier_id: MISSING }],
  [
    'field of another pool',
    { registry_version_id: VERSION, registry_field_id: OPEN_FIELD, display_name: 'ספק' },
  ],
  ['no field', { registry_version_id: VERSION, display_name: 'ספק' }],
  [
    'pool without unit',
    {
      registry_version_id: OPEN_VERSION,
      registry_field_id: OPEN_FIELD,
      display_name: 'ספק פתוח',
    },
  ],
  ['short name', { ...pool, display_name: 'א' }],
];

describe('supplier detail and membership routes answer as the SQL functions did', () => {
  let h: Harness;
  before(async () => {
    h = await harness(ACCESS_FIXTURE + FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  /** Suppliers, numbers, memberships and contacts, by supplier name, without ids and times. */
  async function rows() {
    const tables = [
      `select display_name, entity_kind, status, review_status from public.suppliers`,
      `select s.display_name, i.scheme, i.value, i.review_status from public.supplier_identifiers i
        join public.suppliers s on s.id = i.supplier_id`,
      `select s.display_name, m.registry_version_id, m.registry_field_id,
        m.registered_from::text, m.registered_until::text, m.engagement_started_on::text,
        m.dates_source from public.memberships m join public.suppliers s on s.id = m.supplier_id`,
      `select s.display_name, c.kind, c.value, c.status from public.supplier_contacts c
        join public.suppliers s on s.id = c.supplier_id`,
    ];
    const read = await Promise.all(tables.map((sql) => h.pg.query(sql)));
    return read.map(({ rows: found }) => found.map((row) => JSON.stringify(row)).sort());
  }

  async function nameOf(id: unknown) {
    const { rows: found } = await h.pg.query<{ display_name: string }>(
      'select display_name from public.suppliers where id = $1',
      [id],
    );
    return found[0]?.display_name ?? 'unknown';
  }

  /** The old function's answer and the rows it leaves, then everything rolled back. */
  async function old(user: string, sql: string, args: unknown[]): Promise<Outcome> {
    const key = `${String(g.next())} ${user}`;
    return (await g.was(key, async () => compact(await liveOld(user, sql, args)))) as Outcome;
  }
  async function liveOld(user: string, sql: string, args: unknown[]) {
    await h.pg.exec('begin');
    await h.pg.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: user, role: 'authenticated', email: `${user}@example.test` }),
    ]);
    await h.pg.exec('savepoint attempt; set local role authenticated');
    let answer: unknown;
    try {
      const { rows: result } = await h.pg.query<{ v: unknown }>(sql, args);
      answer = result[0]?.v;
      await h.pg.exec('reset role');
    } catch (error) {
      await h.pg.exec('rollback to savepoint attempt');
      const { code, message } = error as { code?: string; message: string };
      answer = /^(invalid|reason):/u.test(message) ? message : String(code);
    }
    const left = await rows();
    if (typeof answer === 'string' && /^[0-9a-f-]{36}$/u.test(answer))
      answer = await nameOf(answer);
    await h.pg.exec('rollback');
    return { answer, left };
  }
  async function now(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/suppliers/${path}`, await h.token(user), init);
    let answer: unknown;
    if (response.ok) answer = await response.json();
    else {
      const { message } = (await response.json()) as { message: string };
      answer = /^(invalid|reason):/u.test(message) ? message : STATUS_CODE[response.status];
    }
    return { answer, left: await rows() };
  }

  /** The old answer in the shape the site reads (web/src/data/supplier-detail.ts). */
  function asSiteReads(value: unknown) {
    if (typeof value !== 'object' || value === null) return value;
    const raw = value as { identifiers: Record<string, unknown>[]; audit: unknown[] | null };
    const pick = (row: Record<string, unknown>, keys: string[]) =>
      Object.fromEntries(keys.map((key) => [key, row[key]]));
    const idKeys = ['id', 'scheme', 'value', 'review_status', 'source', 'registrar_status'];
    const auditKeys = ['id', 'table_name', 'row_id', 'operation', 'changes', 'created_at'];
    return {
      ...raw,
      identifiers: raw.identifiers.map((row) =>
        pick(row, [...idKeys, 'registry_details', 'checked_at']),
      ),
      audit: raw.audit?.map((row) => pick(row as Record<string, unknown>, auditKeys)) ?? null,
    };
  }

  it('reads a supplier page the same way for every role', async () => {
    await h.pg.exec(`update public.supplier_identifiers set registrar_status = 'active',
      registry_details = '{"a": 1}', checked_at = now() where value = '512345678'`);
    for (const [role, user] of Object.entries(USERS)) {
      for (const supplier of [SUPPLIER, RETIRED, MISSING]) {
        const label = `${role}: ${supplier}`;
        const sql = 'select public.supplier_detail($1) as v';
        const before = await g.was(label, async () =>
          asSiteReads((await liveOld(user, sql, [supplier])).answer),
        );
        const after = await now(user, 'detail', { supplier });
        assert.deepEqual(stable(after.answer), before, label);
      }
    }
    const admin = await now(USERS.admin, 'detail', { supplier: SUPPLIER });
    const page = admin.answer as { contacts: { map: unknown }[]; audit: unknown[] };
    assert.ok(page.audit.length > 0, 'the admin sees history');
    assert.ok(
      page.contacts.some((contact) => contact.map !== null),
      'a map answer is read',
    );
  });

  it('saves a membership the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS).reverse()) {
      for (const [name, membership] of MEMBERSHIPS) {
        const sql = 'select public.save_supplier_membership($1::jsonb) as v';
        const before = await old(user, sql, [JSON.stringify(membership)]);
        const after = await now(user, 'save-membership', membership);
        if (typeof after.answer === 'object' && after.answer !== null) {
          after.answer = await nameOf((after.answer as { supplier: string }).supplier);
        }
        assert.deepEqual(stable(compact(after)), before, `${role}: ${name}`);
      }
    }
    const { rows: saved } = await h.pg.query(
      `select distinct display_name from public.suppliers where display_name in ('יועץ חדש', 'ספק פתוח')`,
    );
    assert.equal(
      saved.length,
      2,
      'an editor saved in its pool and an admin in a pool without unit',
    );
  });

  it('refuses bad input and a missing token', async () => {
    const token = await h.token(USERS.admin);
    const send = (path: string, body: unknown, auth?: string) =>
      h.request(`/suppliers/${path}`, auth, { method: 'POST', body: JSON.stringify(body) });
    const unknownField = await send('save-membership', { ...pool, colour: 'red' }, token);
    assert.equal(unknownField.status, 400);
    const longName = await send(
      'save-membership',
      { ...pool, display_name: 'א'.repeat(501) },
      token,
    );
    assert.equal(longName.status, 400);
    assert.equal((await send('detail', { supplier: 'x' }, token)).status, 400);
    assert.equal((await send('detail', { supplier: SUPPLIER })).status, 401);
    assert.equal((await send('save-membership', pool)).status, 401);
  });
});
