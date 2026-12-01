// A supplier's status and a staff change's cancel when the api function writes as the
// signed-in user (#338): only an admin changes the status, only to active or inactive,
// and only the sender cancels their own waiting staff change, to cancelled and nothing else.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' });

describe('supplier status and change cancel written as the user', () => {
  let db: PGlite;
  const run = (user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<Record<string, unknown>>(sql, params));
  const refused = (user: string, sql: string, params: unknown[] = []) =>
    assert.rejects(run(user, sql, params), { code: '42501' });

  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  const deactivate = `update public.suppliers set status = 'inactive', status_reason = 'סגר',
    status_changed_on = $2 where id = $1`;

  it('lets only an admin change the status', async () => {
    for (const role of ['editor', 'manager'] as const) {
      await refused(USERS[role], deactivate, [SUPPLIER, today]);
    }
    await run(USERS.admin, deactivate, [SUPPLIER, today]);
    const { rows } = await db.query<{ status: string }>(
      'select status from public.suppliers where id = $1',
      [SUPPLIER],
    );
    assert.equal(rows[0]?.status, 'inactive');
    await run(
      USERS.admin,
      `update public.suppliers set status = 'active', status_reason = null,
      status_changed_on = null where id = $1`,
      [SUPPLIER],
    );
  });

  it('keeps merging to the merge functions', async () => {
    await refused(USERS.admin, `update public.suppliers set status = 'merged' where id = $1`, [
      SUPPLIER,
    ]);
  });

  it('still lets an editor edit the other columns', async () => {
    const { rows } = await run(
      USERS.editor,
      `update public.suppliers set note = 'הערה'
      where id = $1 returning id`,
      [SUPPLIER],
    );
    assert.equal(rows.length, 1);
  });

  async function staffChange(by: string, origin = 'staff') {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.supplier_change_requests (supplier_id, change_kind, new_value, checks,
        outcome, status, origin, created_by)
      values ($1, 'rename', 'שם חדש', '[]', 'green', 'pending', $2, $3) returning id`,
      [SUPPLIER, origin, by],
    );
    return rows[0]?.id ?? '';
  }
  const setStatus = (user: string, id: string, status: string) =>
    run(user, 'update public.supplier_change_requests set status = $2 where id = $1 returning id', [
      id,
      status,
    ]);

  it('lets the sender cancel only their own waiting staff change', async () => {
    const own = await staffChange(USERS.editor);
    await assert.rejects(setStatus(USERS.admin, own, 'cancelled'), { code: '42501' });
    await assert.rejects(setStatus(USERS.editor, own, 'approved'), { code: '42501' });
    assert.equal((await setStatus(USERS.editor, own, 'cancelled')).rows.length, 1);
    assert.equal((await setStatus(USERS.editor, own, 'cancelled')).rows.length, 0);
    const proposal = await staffChange(USERS.editor, 'supplier');
    assert.equal((await setStatus(USERS.editor, proposal, 'cancelled')).rows.length, 0);
  });
});
