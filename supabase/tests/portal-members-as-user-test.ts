// The people of a supplier written straight to the tables as the signed-in user, as the api
// function does (#409): owner policies, column grants and triggers carry the rules the old
// security definer functions kept. Staff invites and admin decisions must still work.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { OTHER_SUPPLIER, PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';

const DENIED = { code: '42501' };

describe('supplier people written as the user', () => {
  let db: PGlite;
  const run = <T>(user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const insert = (user: string, ...rest: [supplier: string, email: string, role?: string]) =>
    run<{ id: string }>(
      user,
      'insert into public.supplier_invites (supplier_id, email, role) values ($1, $2, $3) returning id',
      [rest[0], rest[1], rest[2] ?? 'member'],
    );
  async function colleague(supplier: string, role = 'member') {
    const id = randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [id]);
    const { rows } = await db.query<{ id: string }>(
      `insert into public.supplier_accounts (user_id, supplier_id, role, status, method, decided_at)
       values ($1, $2, $3, 'active', 'invite', now()) returning id`,
      [id, supplier, role],
    );
    return rows[0]?.id ?? '';
  }

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('lets an owner invite, change and withdraw only for their supplier', async () => {
    const { rows } = await insert(PEOPLE.owner, SUPPLIER, ' New@Example.test ', 'member');
    const id = rows[0]?.id ?? '';
    const stored = await db.query<{ email: string; created_by: string }>(
      'select email, created_by from public.supplier_invites where id = $1',
      [id],
    );
    assert.deepEqual(stored.rows[0], { email: 'new@example.test', created_by: PEOPLE.owner });
    const set = (user: string, sql: string) => run(user, sql, [id]);
    await set(PEOPLE.owner, "update public.supplier_invites set role = 'owner' where id = $1");
    await assert.rejects(insert(PEOPLE.owner, SUPPLIER, 'b@example.test', 'boss'), {
      message: 'reason:bad_choice',
    });
    await assert.rejects(insert(PEOPLE.owner, SUPPLIER, 'bad', 'member'), {
      message: 'Invalid email',
    });
    await assert.rejects(insert(PEOPLE.owner, OTHER_SUPPLIER, 'c@example.test'), DENIED);
    await assert.rejects(insert(PEOPLE.otherOwner, SUPPLIER, 'c@example.test'), DENIED);
    await assert.rejects(insert(PEOPLE.waiting, SUPPLIER, 'c@example.test'), DENIED);
    const other = await run(
      PEOPLE.otherOwner,
      'update public.supplier_invites set expires_at = now() where id = $1 returning id',
      [id],
    );
    assert.equal(other.rows.length, 0);
    const seen = await run(
      PEOPLE.otherOwner,
      'select id from public.supplier_invites where id = $1',
      [id],
    );
    assert.equal(seen.rows.length, 0);
    const cancelled = await set(
      PEOPLE.owner,
      'update public.supplier_invites set expires_at = now() where id = $1 returning id',
    );
    assert.equal(cancelled.rows.length, 1);
    await assert.rejects(
      set(PEOPLE.owner, 'update public.supplier_invites set accepted_at = now() where id = $1'),
      /permission denied/u,
    );
  });

  it('keeps staff invites on the staff rules', async () => {
    await assert.rejects(insert(USERS.editor, SUPPLIER, 'unknown@example.test'), {
      message: 'reason:invite_email_unknown',
    });
    const { rows } = await insert(USERS.editor, SUPPLIER, 'office@example.co.il');
    assert.equal(rows.length, 1);
    // Staff may not change an invite: no policy lets them, so nothing is touched.
    const touched = await run(
      USERS.editor,
      "update public.supplier_invites set role = 'member' returning id",
    );
    assert.equal(touched.rows.length, 0);
  });

  it('lets an owner revoke only an active person of their supplier, with the fixed note', async () => {
    const mate = await colleague(SUPPLIER);
    const foreign = await colleague(OTHER_SUPPLIER);
    const revoke = (user: string, id: string) =>
      run(
        user,
        "update public.supplier_accounts set status = 'revoked', decision_note = 'x' where id = $1 returning id",
        [id],
      );
    assert.equal((await revoke(PEOPLE.otherOwner, mate)).rows.length, 0);
    assert.equal((await revoke(PEOPLE.owner, foreign)).rows.length, 0);
    await assert.rejects(
      run(PEOPLE.owner, "update public.supplier_accounts set status = 'pending' where id = $1", [
        mate,
      ]),
      DENIED,
    );
    await assert.rejects(
      run(PEOPLE.owner, "update public.supplier_accounts set role = 'owner' where id = $1", [mate]),
      /permission denied/u,
    );
    assert.equal((await revoke(PEOPLE.owner, mate)).rows.length, 1);
    const done = await db.query<{ note: string; by: string }>(
      'select decision_note as note, decided_by as by from public.supplier_accounts where id = $1',
      [mate],
    );
    assert.deepEqual(done.rows[0], { note: 'הוסר בידי מורשה של הספק', by: PEOPLE.owner });
    const owners = await db.query<{ id: string }>(
      'select id from public.supplier_accounts where user_id = $1 and supplier_id = $2',
      [PEOPLE.owner, SUPPLIER],
    );
    await assert.rejects(revoke(PEOPLE.owner, owners.rows[0]?.id ?? ''), { message: 'Last owner' });
  });

  it('keeps the admin decision path', async () => {
    const waiting = await db.query<{ id: string }>(
      'select id from public.supplier_accounts where user_id = $1',
      [PEOPLE.waiting],
    );
    const decided = await run(
      USERS.admin,
      "update public.supplier_accounts set status = 'active' where id = $1 returning status",
      [waiting.rows[0]?.id],
    );
    assert.equal(decided.rows.length, 1);
  });

  it('refuses the helpers to anyone who is not an owner of the supplier', async () => {
    const invite = (await insert(PEOPLE.owner, SUPPLIER, 'helper@example.test')).rows[0]?.id;
    const mate = await colleague(SUPPLIER);
    const calls: [string, unknown[]][] = [
      ['select private.portal_members_read($1::uuid)', [SUPPLIER]],
      ['select private.portal_invite_supplier($1::uuid)', [invite]],
      ['select private.portal_account_supplier($1::uuid)', [mate]],
    ];
    const stranger = randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [stranger]);
    for (const user of [PEOPLE.otherOwner, stranger, USERS.admin, USERS.editor]) {
      for (const [sql, args] of calls) {
        await assert.rejects(run(user, sql, args), DENIED, `${user} ${sql}`);
      }
    }
    for (const [sql, args] of calls) await run(PEOPLE.owner, sql, args);
    await assert.rejects(run(PEOPLE.owner, 'select private.stage_invite_update()'), /trigger/u);
  });
});
