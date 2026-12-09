// The catalog carries each supplier's stored numbers for search (issue #364).
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { harnessOn, post } from '../functions/tests/api-support.ts';
import { ACCESS_FIXTURE, SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const SECOND = '40000000-0000-0000-0000-000000000002';
const MERGED = '40000000-0000-0000-0000-000000000000';

interface Catalog {
  suppliers: unknown[][];
  identifiers: [number, string][];
}

// POST /catalog/snapshot, which replaced catalog_snapshot.
async function catalogAs(db: PGlite, user: string): Promise<Catalog | undefined> {
  const path = '/catalog/snapshot';
  return ((await post(await harnessOn(db), user, { path, body: {} })) as { catalog?: Catalog })
    .catalog;
}

/** The numbers in the catalog, each with the id of the supplier its position names. */
function numbers(catalog: Catalog): [string, string][] {
  return catalog.identifiers.map(([at, value]) => [String(catalog.suppliers[at]?.[0]), value]);
}

describe('catalog identifiers', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
    // A merged supplier sorts first: it is not in the catalog, so positions must skip it.
    await db.exec(`
      insert into public.suppliers (id, display_name) values ('${SECOND}', 'ספק שני');
      insert into public.suppliers (id, display_name, status, merged_into_id)
        values ('${MERGED}', 'ספק ממוזג', 'merged', '${SECOND}');
      insert into public.supplier_identifiers (supplier_id, scheme, value, review_status) values
        ('${SECOND}', 'nonprofit', '580012345', 'verified'),
        ('${SECOND}', 'vat_dealer', '300000001', 'rejected'),
        ('${MERGED}', 'company', '519999999', 'needs_review');
      insert into public.identifier_candidates (supplier_id, scheme, value, source,
        searched_name) values ('${SECOND}', 'company', '514444444', 'companies_registrar',
        'ספק שני');
    `);
  });
  after(async () => {
    await db.close();
  });

  it('lists stored numbers by supplier position, without rejected ones or candidates', async () => {
    const catalog = await catalogAs(db, USERS.viewer);
    assert.ok(catalog);
    assert.deepEqual(numbers(catalog), [
      [SUPPLIER, '512345678'],
      [SECOND, '580012345'],
    ]);
  });

  it("keeps a private person's ID number out, even for an editor who may see it", async () => {
    const catalog = await catalogAs(db, USERS.editor);
    assert.ok(catalog);
    assert.ok(!catalog.identifiers.some(([, value]) => value === '012345678'));
    const direct = await as(db, USERS.editor, () =>
      db.query(`select 1 from public.supplier_identifiers where scheme = 'personal_id'`),
    );
    assert.equal(direct.rows.length, 1);
  });

  it('sends no catalog, and so no numbers, to a user who is not an active member', async () => {
    assert.equal(await catalogAs(db, USERS.pending), undefined);
    assert.equal(await catalogAs(db, USERS.blocked), undefined);
  });
});
