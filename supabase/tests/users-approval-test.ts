import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { harnessOn, post, type Harness } from '../functions/tests/api-support.ts';
import { ACCESS_FIXTURE, USERS, UNIT_1, UNIT_2 } from './access-fixture.ts';
import { migratedDatabase } from './pglite.ts';
// Through the /access routes that replaced decide_profile, grant_role and revoke_role.
describe('user administration invariants used by R5', () => {
  let db: PGlite;
  let api: Harness;
  before(async () => {
    db = await migratedDatabase();
    api = await harnessOn(db);
    await db.exec(ACCESS_FIXTURE);
  });
  const decide = (actor: string | null, user: string, [decision, note]: [string, null]) =>
    post(api, actor, { path: '/access/profiles/decide', body: { user, decision, note } });
  const grantRole = (actor: string, user: string, [role, unit]: [string, string | null]) =>
    post(api, actor, { path: '/access/grants', body: { user, role, unit } });
  after(async () => {
    await db.close();
  });
  it('does not allow an active administrator to decide their own active profile again', async () => {
    await assert.rejects(decide(USERS.admin, USERS.admin, ['active', null]), /not authorized/i);
  });
  it('does not let a pending profile with an admin grant approve itself', async () => {
    await db.query("insert into public.role_grants(user_id,role) values($1,'admin')", [
      USERS.pending,
    ]);
    await assert.rejects(decide(USERS.pending, USERS.pending, ['active', null]), /not authorized/i);
    const profile = await db.query<{ status: string }>(
      'select status from public.profiles where user_id=$1',
      [USERS.pending],
    );
    assert.equal(profile.rows[0]?.status, 'pending');
    await db.query("delete from public.role_grants where user_id=$1 and role='admin'", [
      USERS.pending,
    ]);
  });
  it('refuses unrelated or inactive roles and anon before changing a pending request', async () => {
    for (const actor of [
      null,
      USERS.viewer,
      USERS.editor,
      USERS.auditor,
      USERS.pending,
      USERS.blocked,
      USERS.otherViewer,
    ]) {
      await assert.rejects(decide(actor, USERS.pending, ['active', null]));
    }
    const profile = await db.query<{ status: string }>(
      'select status from public.profiles where user_id=$1',
      [USERS.pending],
    );
    assert.equal(profile.rows[0]?.status, 'pending');
  });
  it('needs a reason to reject an access request', async () => {
    // The profiles_check constraint (23514); the route does not echo its name.
    await assert.rejects(decide(USERS.manager, USERS.pending, ['rejected', null]), {
      code: '23514',
    });
  });
  it('allows another unit manager to approve and records the reviewer and initial viewer role', async () => {
    await decide(USERS.manager, USERS.pending, ['active', null]);
    const row = await db.query<{ reviewed_by: string; status: string }>(
      'select reviewed_by,status from public.profiles where user_id=$1',
      [USERS.pending],
    );
    assert.equal(row.rows[0]?.reviewed_by, USERS.manager);
    assert.equal(row.rows[0].status, 'active');
    const grant = await db.query<{ role: string; unit_id: string }>(
      'select role,unit_id from public.role_grants where user_id=$1 and revoked_at is null',
      [USERS.pending],
    );
    assert.deepEqual(grant.rows, [{ role: 'viewer', unit_id: UNIT_1 }]);
  });
  it('keeps manager grants scoped and prevents removal of the last administrator', async () => {
    await assert.rejects(
      grantRole(USERS.manager, USERS.viewer, ['admin', null]),
      /not authorized/i,
    );
    await assert.rejects(
      grantRole(USERS.manager, USERS.viewer, ['editor', UNIT_2]),
      /not authorized/i,
    );
    const grant = await db.query<{ id: string }>(
      "select id from public.role_grants where user_id=$1 and role='admin'",
      [USERS.admin],
    );
    const revoke = { grant: grant.rows[0]?.id };
    await assert.rejects(
      post(api, USERS.admin, { path: '/access/grants/revoke', body: revoke }),
      /reason:last_admin/,
    );
  });
});
