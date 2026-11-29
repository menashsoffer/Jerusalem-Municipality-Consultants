import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { applyMigrations, migratedDatabase } from './pglite.ts';

// The data fix of 29.11.2026 renames production halls by id, so the test seeds one of them
// with its mixed-up name and one merged row that must stay as it is.
const FIX = '20261129211000';
const HALL = '27f7e801-3697-43d4-aaf2-b3ea402558b4';
const MERGED = 'ae65b4f8-b8fc-46d0-840f-fbb3b84ee909';
const TARGET = '00000000-0000-0000-0000-0000000000aa';
const OLD = 'אוסישקין הקונגרסים אולם בנייני האומה מרכז';

const SEED = `
  insert into public.suppliers (id, display_name) values
    ('${HALL}', '${OLD}'), ('${TARGET}', 'יעד');
  insert into public.suppliers (id, display_name, status, merged_into_id)
    values ('${MERGED}', 'אורנים הקונגרסים', 'merged', '${TARGET}');
`;

describe('fixing mixed-up hall names', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase({ until: FIX });
    await db.exec(SEED);
    await applyMigrations(db, { after: FIX });
  });
  after(async () => {
    await db.close();
  });

  const nameOf = async (id: string) =>
    (
      await db.query<{ display_name: string }>(
        'select display_name from public.suppliers where id = $1',
        [id],
      )
    ).rows[0]?.display_name;

  it('shows the hall in the right word order', async () => {
    assert.equal(await nameOf(HALL), 'מרכז הקונגרסים בנייני האומה – אולם אוסישקין');
  });

  it('keeps the old name as a former name for search', async () => {
    const names = await db.query<{ name: string; kind: string }>(
      'select name, kind from public.supplier_names where supplier_id = $1',
      [HALL],
    );
    assert.ok(names.rows.some((n) => n.name === OLD && n.kind === 'former_name'));
  });

  it('leaves a merged row alone', async () => {
    assert.equal(await nameOf(MERGED), 'אורנים הקונגרסים');
  });
});
