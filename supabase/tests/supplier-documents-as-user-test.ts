// A supplier document decided by a direct update as the signed-in user, and the private read
// functions behind the queues, as the api function uses them (#339).
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { DOCUMENTS, PEOPLE, SUPPLIER_DOCUMENT_FIXTURE } from './supplier-account-fixture.ts';

describe('supplier documents decided as the user', () => {
  let db: PGlite;
  const run = <T>(user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  type Move = [status: string, note: string | null, until?: string];
  const decide = (user: string, id: string, [status, note, until]: Move) =>
    run<{ status: string }>(
      user,
      `update public.supplier_documents set status = $2, review_note = $3,
        valid_until = coalesce($4::date, valid_until) where id = $1 returning status`,
      [id, status, note, until ?? null],
    );
  const statusOf = async (id: string) => {
    const { rows } = await db.query<{ status: string }>(
      'select status from public.supplier_documents where id = $1',
      [id],
    );
    return rows[0]?.status;
  };

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_DOCUMENT_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('leaves a decision to an admin: others change no row', async () => {
    const others = [USERS.manager, USERS.editor, USERS.viewer, USERS.auditor, PEOPLE.owner];
    for (const user of others) {
      assert.equal(
        (await decide(user, DOCUMENTS.pending, ['approved', null])).rows.length,
        0,
        user,
      );
    }
    assert.equal(await statusOf(DOCUMENTS.pending), 'pending');
  });

  it('refuses a direct call of the decision helper by anyone but an admin', async () => {
    // A forged row: the caller needs no read access to build it.
    const call = `select private.decide_document(r, r) from jsonb_populate_record(
      null::public.supplier_documents, jsonb_build_object('id', $1::uuid, 'supplier_id', $2::uuid,
      'kind', 'insurance', 'status', 'approved')) r`;
    const others = [USERS.manager, USERS.editor, USERS.viewer, USERS.auditor, PEOPLE.owner];
    for (const user of others) {
      await assert.rejects(run(user, call, [DOCUMENTS.pending, SUPPLIER]), { code: '42501' }, user);
    }
    assert.equal(await statusOf(DOCUMENTS.approved), 'approved');
  });

  it('needs a reason to reject and refuses a move that is not a decision', async () => {
    await assert.rejects(decide(USERS.admin, DOCUMENTS.other, ['rejected', ' x ']), {
      message: 'reason:reason_required',
    });
    await assert.rejects(decide(USERS.admin, DOCUMENTS.other, ['replaced', null]), {
      code: '42501',
    });
    await assert.rejects(
      run(USERS.admin, `update public.supplier_documents set storage_path = 'x/y.pdf'`),
      /permission denied/u,
    );
  });

  it('refuses a corrected date that is not a day within ten years', async () => {
    for (const until of ['2020-01-01', '2999-01-01']) {
      await assert.rejects(decide(USERS.admin, DOCUMENTS.pending, ['approved', null, until]), {
        message: 'reason:date_invalid',
      });
    }
  });

  it('approves, stamps the review and replaces the earlier approved document', async () => {
    const { rows } = await run<{ valid_until: string; reviewed_by: string; review_note: string }>(
      USERS.admin,
      `update public.supplier_documents set status = 'approved', review_note = ' תקין ',
        valid_until = '2031-01-01' where id = $1
        returning to_char(valid_until, 'YYYY-MM-DD') as valid_until, reviewed_by, review_note`,
      [DOCUMENTS.pending],
    );
    assert.deepEqual(rows, [
      { valid_until: '2031-01-01', reviewed_by: USERS.admin, review_note: 'תקין' },
    ]);
    assert.equal(await statusOf(DOCUMENTS.pending), 'approved');
    assert.equal(await statusOf(DOCUMENTS.approved), 'replaced');
    assert.equal(
      (await decide(USERS.admin, DOCUMENTS.pending, ['rejected', 'שגוי'])).rows.length,
      0,
    );
  });

  it('rejects with a reason', async () => {
    await decide(USERS.admin, DOCUMENTS.other, ['rejected', 'לא קריא']);
    assert.equal(await statusOf(DOCUMENTS.other), 'rejected');
  });

  it('reads the queues and a supplier’s accounts by role', async () => {
    for (const [name, call] of [
      ['link_queue', 'private.link_queue()'],
      ['document_queue', 'private.document_queue()'],
    ] as const) {
      for (const user of Object.values(USERS).filter((u) => u !== USERS.admin)) {
        await assert.rejects(run(user, `select ${call}`), { code: '42501' }, `${name} ${user}`);
      }
      const { rows } = await run<{ v: unknown[] }>(USERS.admin, `select ${call} as v`);
      assert.ok(Array.isArray(rows[0]?.v), name);
    }
    const area = 'select private.area_accounts($1) as v';
    for (const user of [USERS.admin, USERS.viewer, USERS.auditor]) {
      const { rows } = await run<{ v: unknown[] }>(user, area, [SUPPLIER]);
      assert.equal(rows[0]?.v.length, 2, user);
    }
    await assert.rejects(run(PEOPLE.owner, area, [SUPPLIER]), { code: '42501' });
  });
});
