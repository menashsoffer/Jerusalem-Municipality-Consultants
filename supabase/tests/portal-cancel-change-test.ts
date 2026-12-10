// private.portal_cancel_change (20261224000000): a supplier cancels only its own waiting
// proposal. The helper is security definer and granted to authenticated, so it checks the
// caller itself; these direct calls prove that nobody else can cancel a proposal through it.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';

const PROPOSE = `insert into public.supplier_change_requests
  (supplier_id, change_kind, new_value, reason, origin)
  values ($1, 'rename', $2, 'מיזוג עם חברה אחרת', 'supplier')`;
const CANCEL = 'select private.portal_cancel_change($1::uuid) as v';

describe('private.portal_cancel_change', () => {
  let db: PGlite;
  const run = <T>(user: string | null, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const cancel = async (user: string | null, id: string) =>
    (await run<{ v: boolean }>(user, CANCEL, [id])).rows[0]?.v;
  const statusOf = async (id: string) =>
    (
      await db.query<{ status: string }>(
        'select status from public.supplier_change_requests where id = $1',
        [id],
      )
    ).rows[0]?.status;

  /** A fresh waiting proposal of the SUPPLIER owner. */
  async function proposal(): Promise<string> {
    await db.query(
      `update public.supplier_change_requests set status = 'cancelled' where status = 'pending'`,
    );
    await run(PEOPLE.owner, PROPOSE, [SUPPLIER, 'שם חדש לחברה']);
    const { rows } = await db.query<{ id: string }>(
      `select id from public.supplier_change_requests
        where origin = 'supplier' and status = 'pending'`,
    );
    const id = rows[0]?.id;
    assert.ok(id);
    return id;
  }

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('lets the owner cancel its own waiting proposal once', async () => {
    const id = await proposal();
    assert.equal(await cancel(PEOPLE.owner, id), true);
    assert.equal(await statusOf(id), 'cancelled');
    assert.equal(await cancel(PEOPLE.owner, id), false);
  });

  it('refuses anyone else, staff included, and leaves the proposal waiting', async () => {
    const id = await proposal();
    for (const user of [PEOPLE.otherOwner, PEOPLE.waiting, ...Object.values(USERS)]) {
      assert.equal(await cancel(user, id), false, user);
    }
    assert.equal(await statusOf(id), 'pending');
  });

  it('cannot be called without a signed-in user', async () => {
    const id = await proposal();
    await assert.rejects(run(null, CANCEL, [id]), { code: '42501' });
    assert.equal(await statusOf(id), 'pending');
  });

  it('never cancels a staff change', async () => {
    await db.query(
      `insert into public.supplier_change_requests
        (supplier_id, change_kind, new_value, reason, origin, status, created_by, outcome, checks)
        values ($1, 'rename', 'שם', 'סיבה', 'staff', 'pending', $2, 'yellow', '[]')`,
      [SUPPLIER, PEOPLE.owner],
    );
    const { rows } = await db.query<{ id: string }>(
      `select id from public.supplier_change_requests where origin = 'staff'`,
    );
    const id = rows[0]?.id ?? '';
    assert.equal(await cancel(PEOPLE.owner, id), false);
    assert.equal(await statusOf(id), 'pending');
  });
});
