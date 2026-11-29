import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { applyMigrations, migratedDatabase } from './pglite.ts';

// The data fix of 29.11.2026 edits production fields by id, so the test seeds a coded field,
// a duplicate and the field it merges into. One supplier is on both (as in production), the
// other only on the duplicate.
const FIX = '20261130010000';
const UNIT = '00000000-0000-0000-0000-0000000000a1';
const REGISTRY = '00000000-0000-0000-0000-0000000000a2';
const VERSION = '00000000-0000-0000-0000-0000000000a3';
const SUPPLIER = '00000000-0000-0000-0000-0000000000a4';
const OTHER = '00000000-0000-0000-0000-0000000000a5';
const CODED = 'a99f6bf0-17d3-4d43-9ed5-e7f48fad5ed9';
const DUPLICATE = '420968d8-89c0-4268-be0c-0aa37af303b9';
const KEPT = 'e96d25c9-bf14-432d-b99f-2fa4fcb49f2b';

const SEED = `
  insert into public.org_units (id, name, kind) values ('${UNIT}', 'מינהל', 'administration');
  insert into public.registries (id, name, owner_unit_id, kind)
    values ('${REGISTRY}', 'מאגר', '${UNIT}', 'consultants_3_8');
  insert into public.registry_versions (id, registry_id) values ('${VERSION}', '${REGISTRY}');
  insert into public.registry_fields (id, registry_id, source_text) values
    ('${CODED}', '${REGISTRY}', 'א. תכנון ובניה'),
    ('${DUPLICATE}', '${REGISTRY}', 'נגישות מתו"ס , קונסטרוקציה, יציבות מבני ם'),
    ('${KEPT}', '${REGISTRY}', 'נגישות מתו"ס , קונסטרוקציה, יציבות מבנים');
  insert into public.suppliers (id, display_name) values ('${SUPPLIER}', 'ספק'), ('${OTHER}', 'אחר');
  insert into public.memberships (supplier_id, registry_version_id, registry_field_id) values
    ('${SUPPLIER}', '${VERSION}', '${DUPLICATE}'),
    ('${SUPPLIER}', '${VERSION}', '${KEPT}'),
    ('${OTHER}', '${VERSION}', '${DUPLICATE}');
`;

interface Field {
  id: string;
  source_text: string;
  source_code: string | null;
}

describe('fixing coded and split registry fields', () => {
  let db: PGlite;
  let fields: Field[];
  before(async () => {
    db = await migratedDatabase({ until: FIX });
    await db.exec(SEED);
    await applyMigrations(db, { after: FIX });
    const result = await db.query<Field>(
      'select id, source_text, source_code from public.registry_fields where registry_id = $1',
      [REGISTRY],
    );
    fields = result.rows;
  });
  after(async () => {
    await db.close();
  });

  it('moves the section code out of the text', () => {
    const coded = fields.find((f) => f.id === CODED);
    assert.ok(coded);
    assert.equal(coded.source_text, 'תכנון ובניה');
    assert.equal(coded.source_code, 'א');
  });

  it('removes the duplicate field and keeps one membership per supplier on the kept field', async () => {
    assert.equal(
      fields.some((f) => f.id === DUPLICATE),
      false,
    );
    const members = await db.query<{ supplier_id: string; registry_field_id: string }>(
      'select supplier_id, registry_field_id from public.memberships where registry_version_id = $1' +
        ' order by supplier_id',
      [VERSION],
    );
    assert.deepEqual(members.rows, [
      { supplier_id: SUPPLIER, registry_field_id: KEPT },
      { supplier_id: OTHER, registry_field_id: KEPT },
    ]);
  });
});
