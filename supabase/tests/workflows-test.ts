import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { harnessOn, post, type Harness } from '../functions/tests/api-support.ts';
import { ACCESS_FIXTURE, SUPPLIER, USERS, VERSION } from './access-fixture.ts';
import { as, count, migratedDatabase } from './pglite.ts';

describe('workflow functions', () => {
  let db: PGlite;
  let api: Harness;
  before(async () => {
    db = await migratedDatabase();
    api = await harnessOn(db);
    await db.exec(ACCESS_FIXTURE);
  });
  // Profile and role decisions go through the /access routes that replaced decide_profile,
  // grant_role and revoke_role; a refusal throws with the route's message and SQL code.
  const access = (user: string, path: string, body: unknown) =>
    post(api, user, { path: `/access${path}`, body });
  after(async () => {
    await db.close();
  });

  it('lets only the unit manager or an admin approve a profile', async () => {
    const approve = { user: USERS.pending, decision: 'active' };
    await assert.rejects(access(USERS.editor, '/profiles/decide', approve), { code: '42501' });
    await access(USERS.manager, '/profiles/decide', approve);
    await as(db, USERS.pending, async () => {
      const access = await db.query<{ a: { member: boolean } }>('select public.my_access() a');
      assert.equal(access.rows[0]?.a.member, true);
    });
  });

  it('requires a reason to reject a profile', async () => {
    const user = '10000000-0000-0000-0000-000000000099';
    await db.exec(`insert into auth.users (id) values ('${user}');
      insert into public.profiles (user_id, first_name, last_name, email, job_title, unit_id,
        purpose) values ('${user}', 'n', 'n', 'n@example.test', 'staff',
        '20000000-0000-0000-0000-000000000001', 'testing access')`);
    const reject = { user, decision: 'rejected' };
    // The profiles_check constraint (23514); the route does not echo its name.
    await assert.rejects(access(USERS.admin, '/profiles/decide', reject), { code: '23514' });
    await access(USERS.admin, '/profiles/decide', { ...reject, note: 'לא עובד עירייה' });
  });

  it('never revokes the last admin', async () => {
    const grant = await db.query<{ id: string }>(
      `select id from public.role_grants where role = 'admin'`,
    );
    const revoke = { grant: grant.rows[0]?.id ?? '' };
    await assert.rejects(access(USERS.admin, '/grants/revoke', revoke), /reason:last_admin/);
  });

  it('lets a manager grant editor in their unit but not admin', async () => {
    const unit = '20000000-0000-0000-0000-000000000001';
    await access(USERS.manager, '/grants', { user: USERS.viewer, role: 'editor', unit });
    await assert.rejects(
      access(USERS.manager, '/grants', { user: USERS.viewer, role: 'admin' }),
      /Not authorized/,
    );
  });

  it('merges suppliers and keeps the old name', async () => {
    const other = await db.query<{ id: string }>(`insert into public.suppliers (display_name)
      values ('ספק בע"מ ישן') returning id`);
    const source = other.rows[0]?.id ?? '';
    await db.exec(`insert into public.memberships (supplier_id, registry_version_id)
      values ('${source}', '${VERSION}')`);
    const merge = `select public.merge_suppliers('${source}', '${SUPPLIER}')`;
    await as(db, USERS.editor, async () => {
      await assert.rejects(db.query(merge), /Only an admin/);
    });
    await as(db, USERS.admin, async () => db.query(merge));
    const moved = `select 1 from public.memberships where supplier_id = '${SUPPLIER}'`;
    assert.equal(await count(db, moved), 1);
    const kept = `select 1 from public.supplier_names where supplier_id = '${SUPPLIER}'`;
    assert.equal(await count(db, kept), 1);
    const merged = `select 1 from public.suppliers where id = '${source}' and status = 'merged'`;
    assert.equal(await count(db, merged), 1);
  });

  it('turns an approved category request into a category', async () => {
    const id = await as(db, USERS.viewer, async () => {
      const row = await db.query<{ id: string }>(`insert into public.category_requests
        (proposed_name, description) values ('ייעוץ אקוסטי', 'תחום חסר במאגרים') returning id`);
      return row.rows[0]?.id ?? '';
    });
    const body = { request: id, decision: 'approved', note: 'נדרש' };
    await post(api, USERS.admin, { path: '/admin-queues/category-requests/decide', body });
    assert.equal(await count(db, "select 1 from public.categories where name = 'ייעוץ אקוסטי'"), 1);
  });
});
