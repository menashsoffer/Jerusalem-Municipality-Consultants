import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { postAsSession } from '../functions/tests/api-support.ts';
import { ACCESS_FIXTURE, SUPPLIER, USERS, VERSION, REGISTRY } from './access-fixture.ts';
import { as, count, migratedDatabase } from './pglite.ts';

// The /imports/excel routes, which replaced stage_excel_import, decide_import_rows and
// apply_import_batch, called as the user that as() set.
interface Staged {
  batch_id: string;
  duplicate?: boolean;
  rows: { row_id: number; candidates: unknown[] }[];
}
const stage = async (db: PGlite, batch: unknown) =>
  (await postAsSession(db, { path: '/imports/excel/stage', body: { batch } })) as Staged;
const decide = (db: PGlite, decisions: unknown[]) =>
  postAsSession(db, { path: '/imports/excel/decide', body: { decisions } });
const apply = async (db: PGlite, batch: string) =>
  (await postAsSession(db, { path: '/imports/excel/apply', body: { batch } })) as Record<
    string,
    number
  >;

async function assertReopened(db: PGlite, batchId: string, rowId: number) {
  const first = (await stage(db, { batch_id: batchId })).rows[0];
  assert.ok(first);
  assert.equal(first.candidates.length, 1);
  assert.equal(first.row_id, rowId);
}

describe('Excel import decisions and promotion', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
    await db.exec(`insert into public.supplier_contacts (supplier_id, kind, value, is_primary)
      values ('${SUPPLIER}', 'phone', '025555555', true)`);
    await db.exec(`insert into storage.objects (bucket_id, name, metadata)
      values ('source-files', 'excel/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.xlsx', '{"size": 500}'),
        ('source-files', 'excel/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.xlsx', '{"size": 500}')`);
  });
  after(async () => {
    await db.close();
  });

  it('rejects unsupported files, oversized files and excessive row counts', async () => {
    const valid = {
      file_name: 'source.xlsx',
      storage_path: `excel/${'b'.repeat(64)}.xlsx`,
      content_sha256: 'b'.repeat(64),
      rows: [{ row_number: 1, raw: { name: 'בדיקה' }, edited: { name: 'בדיקה' } }],
    };
    await db.exec(`insert into storage.objects (bucket_id, name, metadata)
      values ('source-files', 'big.xlsx', '{"size": 5242881}')`);
    await as(db, USERS.admin, async () => {
      for (const bad of [
        { ...valid, file_name: 'macros.xlsm' },
        { ...valid, content_sha256: null },
        { ...valid, storage_path: 'big.xlsx' },
        { ...valid, rows: Array.from({ length: 5001 }, () => valid.rows[0]) },
        { ...valid, storage_path: 'elsewhere/file.xlsx' },
        { ...valid, rows: [{ row_number: 1, raw: {}, edited: { name: '=HYPERLINK("x")' } }] },
        { ...valid, rows: [{ row_number: 1, raw: {}, edited: { name: '<script>x</script>' } }] },
        { ...valid, rows: [{ row_number: 1, raw: {}, edited: { name: 'א\u202Eב' } }] },
        { ...valid, rows: [{ row_number: 1, raw: {}, edited: { owner: 'x' } }] },
        { ...valid, rows: [{ row_number: 1, raw: {}, edited: { name: 'א', phone: 5 } }] },
        { ...valid, file_name: '=cmd.xlsx' },
        { rows: valid.rows },
        [],
      ]) {
        await assert.rejects(stage(db, bad));
      }
    });
  });

  it('requires admin decisions, isolates failures and does not repeat promoted rows', async () => {
    const input = {
      file_name: 'source.xlsx',
      storage_path: `excel/${'a'.repeat(64)}.xlsx`,
      content_sha256: 'a'.repeat(64),
      registry_id: REGISTRY,
      registry_version_id: VERSION,
      rows: [
        { row_number: 2, raw: { name: 'ספק' }, edited: { name: 'ספק', phone: '021234567' } },
        {
          row_number: 3,
          raw: { name: 'חדש' },
          edited: { name: 'חדש', scheme: 'personal_id', value: '012345678' },
        },
        {
          row_number: 4,
          raw: { name: 'חדש נוסף' },
          edited: { name: 'חדש נוסף', entity_kind: '', scheme: 'personal_id', value: '000001234' },
        },
      ] as const,
    };
    for (const user of [USERS.auditor, USERS.viewer, USERS.pending, USERS.blocked]) {
      await as(db, user, async () => {
        await assert.rejects(stage(db, input), /authorized/i);
        await assert.rejects(decide(db, []), /authorized/i);
        await assert.rejects(apply(db, VERSION), /authorized/i);
        assert.equal(await count(db, 'select 1 from public.import_rows'), 0);
      });
    }
    // Without a sign-in nothing is staged, decided or applied (excel_import.test.sql had this).
    await as(db, null, async () => {
      await assert.rejects(stage(db, input), { code: 'unauthorized' });
      await assert.rejects(decide(db, []), { code: 'unauthorized' });
      await assert.rejects(apply(db, VERSION), { code: 'unauthorized' });
    });
    await as(db, USERS.admin, async () => {
      const data = await stage(db, input);
      const [first, second, third] = data.rows;
      assert.ok(first && second && third);
      assert.equal(first.candidates.length, 1);
      await assertReopened(db, data.batch_id, first.row_id);
      assert.equal(await count(db, 'select 1 from public.memberships'), 0);
      const linked = 'select 1 from public.import_rows where target_supplier_id is not null';
      assert.equal(await count(db, linked), 0, 'staging does not link a supplier');
      assert.equal((await apply(db, data.batch_id)).pending, 3);
      await decide(db, [
        {
          row_id: first.row_id,
          decision: 'link',
          target_supplier_id: SUPPLIER,
          edited: input.rows[0].edited,
        },
        { row_id: second.row_id, decision: 'new', edited: input.rows[1].edited },
        { row_id: third.row_id, decision: 'new', edited: input.rows[2].edited },
      ]);
      assert.equal(
        await count(
          db,
          `select 1 from public.import_rows where decided_by = '${USERS.admin}' and decided_at is not null`,
        ),
        3,
      );
      const applied = await apply(db, data.batch_id);
      assert.deepEqual([applied.promoted, applied.failed], [2, 1]);
      const source = await db.query<{ name: string }>(
        "select raw ->> 'name' as name from public.import_rows where id = $1",
        [first.row_id],
      );
      assert.equal(source.rows[0]?.name, 'ספק', 'the source row is unchanged after promotion');
      assert.equal(await count(db, 'select 1 from public.memberships'), 2);
      assert.equal(
        await count(db, "select 1 from public.import_rows where error = 'reason:identifier_taken'"),
        1,
      );
      assert.equal(
        await count(
          db,
          "select 1 from public.identifier_candidates where value = '000001234' and source = 'excel_import' and status = 'pending'",
        ),
        1,
      );
      assert.equal(
        await count(
          db,
          `select 1 from public.supplier_contacts where supplier_id = '${SUPPLIER}' and value = '025555555' and is_primary`,
        ),
        1,
      );
      assert.equal(
        await count(
          db,
          `select 1 from public.supplier_contacts where supplier_id = '${SUPPLIER}' and value = '021234567' and not is_primary`,
        ),
        1,
      );
      assert.equal(
        await count(db, "select 1 from public.suppliers where review_status = 'verified'"),
        0,
      );
      await assert.rejects(
        decide(db, [{ row_id: third.row_id, decision: 'new', edited: { name: '@SUM(A1)' } }]),
        /reason:import_decision_invalid/,
      );
      assert.equal((await apply(db, data.batch_id)).promoted, 0);
      assert.equal(await count(db, 'select 1 from public.memberships'), 2);
      assert.equal((await stage(db, input)).duplicate, true);
    });
  });
});
