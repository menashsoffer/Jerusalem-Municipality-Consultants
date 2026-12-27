import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, count, migratedDatabase } from './pglite.ts';

// The procurement guide tables of 20270101000000 and their content (issue #496).
const TABLES = [
  'guide_parties',
  'guide_processes',
  'guide_menu_items',
  'guide_steps',
  'guide_transitions',
  'guide_links',
  'guide_supplier_documents',
];

async function errorCode(action: Promise<unknown>): Promise<string | undefined> {
  try {
    await action;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

describe('procurement guide', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('loads every process, step, connector and link of the inventory', async () => {
    const counts = await Promise.all(
      TABLES.map((table) => count(db, `select 1 from public.${table}`)),
    );
    assert.deepEqual(counts, [9, 19, 18, 422, 413, 221, 10]);
  });

  it('gives every process steps and exactly one end or entry where the file has one', async () => {
    const empty = `select 1 from public.guide_processes p
      where not exists (select 1 from public.guide_steps s where s.process_id = p.id)`;
    assert.equal(await count(db, empty), 0);
    const payment = await db.query<{ kind: string }>(`select s.kind from public.guide_steps s
      join public.guide_processes p on p.id = s.process_id
      where p.title = 'תשלום' and s.kind in ('entry', 'end') order by s.kind`);
    assert.deepEqual(
      payment.rows.map((row) => row.kind),
      ['end', 'entry'],
    );
  });

  it('keeps transitions inside their own process', async () => {
    const crossing = `select 1 from public.guide_transitions t
      join public.guide_steps s on s.id in (t.from_step, t.to_step)
      where s.process_id <> t.process_id`;
    assert.equal(await count(db, crossing), 0);
  });

  it('marks what the inventory could not verify', async () => {
    const dangling = `select 1 from public.guide_transitions
      where (from_step is null or to_step is null) and verification <> 'unverified'`;
    assert.equal(await count(db, dangling), 0);
    assert.equal(
      await count(db, `select 1 from public.guide_steps where verification = 'unverified'`),
      24,
    );
  });

  it('lets every member read the guide', async () => {
    for (const user of [USERS.viewer, USERS.editor, USERS.manager, USERS.admin, USERS.auditor]) {
      const read = await as(db, user, () => count(db, 'select 1 from public.guide_processes'));
      assert.equal(read, 19, user);
    }
  });

  it('shows nothing to pending or blocked users and refuses anon', async () => {
    for (const user of [USERS.pending, USERS.blocked]) {
      const read = await as(db, user, () => count(db, 'select 1 from public.guide_steps'));
      assert.equal(read, 0, user);
    }
    const anon = as(db, null, () => count(db, 'select 1 from public.guide_steps'));
    assert.equal(await errorCode(anon), '42501');
  });

  it('lets nobody change the guide from the site', async () => {
    const write = as(db, USERS.admin, () =>
      db.query(`update public.guide_steps set body = 'x' where id = 1`),
    );
    assert.equal(await errorCode(write), '42501');
  });
});
