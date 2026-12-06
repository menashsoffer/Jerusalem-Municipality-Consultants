// A supplier change written straight to the table as the signed-in user, as the api function
// does (#338): the server, not the caller, sets the checks, outcome, status and author, and a
// decision is checked again whatever the caller sends.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { CHANGE_FIXTURE, NEIGHBOUR, PHONE, TRADER } from './supplier-change-fixture.ts';

interface Saved {
  id: string;
  status: string;
  outcome: string;
  created_by: string;
}

describe('supplier changes written as the user', () => {
  let db: PGlite;
  const run = <T>(user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const insert = (user: string, columns: string, values: unknown[]) =>
    run<Saved>(
      user,
      `insert into public.supplier_change_requests (${columns})
      values (${values.map((_, i) => `$${String(i + 1)}`).join(', ')})
      returning id, status, outcome, created_by`,
      values,
    );
  const rename = (user: string, value: string, reason: string | null) =>
    insert(user, 'supplier_id, change_kind, new_value, reason', [TRADER, 'rename', value, reason]);
  const decide = (user: string, id: string, status: string) =>
    run(user, 'update public.supplier_change_requests set status = $2 where id = $1 returning id', [
      id,
      status,
    ]);

  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE + CHANGE_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('refuses a caller who sets what the server decides', async () => {
    const forged: [string, unknown][] = [
      ['status', 'applied'],
      ['checks', '[]'],
      ['outcome', 'green'],
      ['created_by', USERS.admin],
      ['old_value', 'דנה'],
    ];
    for (const [column, value] of forged) {
      const columns = `supplier_id, change_kind, new_value, reason, ${column}`;
      const values = [TRADER, 'rename', 'דנה כהן', 'כתיב', value];
      await assert.rejects(insert(USERS.editor, columns, values), { code: '42501' }, column);
    }
  });

  it('refuses staff who claim to be a supplier of a supplier they are not linked to', async () => {
    // origin is sendable since #408 (a supplier proposes with it); the trigger checks the link.
    const columns = 'supplier_id, change_kind, new_value, reason, origin';
    const values = [TRADER, 'rename', 'דנה כהן', 'כתיב', 'supplier'];
    await assert.rejects(insert(USERS.editor, columns, values), /reason:supplier_unavailable/u);
  });

  it('refuses a role that may not edit suppliers, and a red change', async () => {
    await assert.rejects(rename(USERS.viewer, 'דנה כהן', 'כתיב'), { code: '42501' });
    await assert.rejects(rename(USERS.editor, 'א', 'שם קצר'), /reason:change_blocked/u);
    await assert.rejects(rename(USERS.editor, 'דנה כהן', null), /reason:change_reason_required/u);
  });

  it('stamps the author and decides the status itself', async () => {
    const { rows } = await insert(USERS.editor, 'supplier_id, change_kind, new_value, reason', [
      NEIGHBOUR,
      'entity_kind',
      'company',
      'רשם',
    ]);
    const [saved] = rows;
    assert.ok(saved);
    assert.equal(saved.created_by, USERS.editor);
    assert.equal(saved.status, 'pending');
  });

  it('lets no one decide their own change or skip the checks', async () => {
    const { rows } = await insert(
      USERS.editor,
      'supplier_id, change_kind, contact_kind, contact_id, new_value',
      [SUPPLIER, 'contact', 'phone', PHONE, ''],
    );
    const id = rows[0]?.id ?? '';
    assert.equal(rows[0]?.status, 'pending');
    await assert.rejects(decide(USERS.editor, id, 'approved'), /reason:self_approval/u);
    await assert.rejects(decide(USERS.manager, id, 'applied'), { code: '42501' });
    await assert.rejects(decide(USERS.manager, id, 'rejected'), /reason:reason_required/u);
    await assert.rejects(decide(USERS.admin, id, 'cancelled'), { code: '42501' });
    assert.equal((await decide(USERS.manager, id, 'approved')).rows.length, 1);
    const { rows: contact } = await db.query<{ status: string }>(
      'select status from public.supplier_contacts where id = $1',
      [PHONE],
    );
    assert.equal(contact[0]?.status, 'outdated');
  });

  it('does not apply a change again later', async () => {
    const { rows } = await rename(USERS.admin, 'דנה כהן ייעוץ ותכנון', 'שם מלא');
    await db.exec(`update public.suppliers set display_name = 'שם אחר' where id = '${TRADER}'`);
    await run(USERS.admin, 'select private.apply_staff_change($1)', [rows[0]?.id]);
    const { rows: name } = await db.query<{ display_name: string }>(
      'select display_name from public.suppliers where id = $1',
      [TRADER],
    );
    assert.equal(name[0]?.display_name, 'שם אחר');
  });
});
