// 20270102000100: the numbers accepted one by one from the registries become verified. The pool
// file's, one accepted together with others, and two different numbers of one supplier stay as they
// were (#529).
import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { applyMigrations, migratedDatabase } from './pglite.ts';

const BEFORE = '20270102000000';
const id = (kind: number, n: number) =>
  `529000${String(kind)}0-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

/** Each number, whose it is (by supplier index) and at which minute it was accepted. */
const NUMBERS = [
  { value: '513396234', source: 'companies_registrar', supplier: 0, minute: 1 },
  { value: '514000009', source: 'nonprofits_registrar', supplier: 1, minute: 2 },
  { value: '514000017', source: 'pool_file', supplier: 2, minute: 3 },
  // Accepted in the same moment as a pool file number.
  { value: '514000025', source: 'companies_registrar', supplier: 3, minute: 3 },
  // Two companies for one supplier.
  { value: '514000033', source: 'companies_registrar', supplier: 4, minute: 4 },
  { value: '514000041', source: 'companies_registrar', supplier: 4, minute: 5 },
];

let db: PGlite;
before(async () => {
  db = await migratedDatabase({ until: BEFORE });
  await db.exec(ACCESS_FIXTURE);
  for (const n of [0, 1, 2, 3, 4]) {
    await db.exec(`insert into public.suppliers (id, display_name)
      values ('${id(1, n)}', 'ספק ${String(n)}')`);
  }
  for (const [n, { value, source, supplier, minute }] of NUMBERS.entries()) {
    await db.exec(`
      insert into public.supplier_identifiers (id, supplier_id, scheme, value, source)
        values ('${id(2, n)}', '${id(1, supplier)}', 'company', '${value}', '${source}');
      insert into public.identifier_candidates (supplier_id, scheme, value, source,
        registrar_name, searched_name, status, decided_by, decided_at, identifier_id)
        values ('${id(1, supplier)}', 'company', '${value}', '${source}', 'א', 'ספק', 'accepted',
          '${USERS.admin}', '2026-12-01 10:0${String(minute)}+00', '${id(2, n)}');`);
  }
  await applyMigrations(db, { after: BEFORE });
});
after(async () => {
  await db.close();
});

it('verifies only the numbers decided one by one, in the name of who accepted them', async () => {
  const { rows } = await db.query<{ value: string; verified_by: string; at: boolean }>(
    `select value, verified_by, verified_at is not null as at from public.supplier_identifiers
      where review_status = 'verified' order by value`,
  );
  assert.deepEqual(
    rows,
    ['513396234', '514000009'].map((value) => ({ value, verified_by: USERS.admin, at: true })),
  );
});
