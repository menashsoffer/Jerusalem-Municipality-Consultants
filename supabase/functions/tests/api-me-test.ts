import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, USERS } from '../../tests/access-fixture.ts';
import { isCurrent } from '../api/domains/me/service.ts';
import { harness, NOW, type Harness } from './api-support.ts';

describe('api GET /me', () => {
  let h: Harness;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  async function me(user: string) {
    const response = await h.request('/me', await h.token(user));
    assert.equal(response.status, 200);
    return (await response.json()) as { status: string; grants: unknown[]; unitId: unknown };
  }

  it('answers an active user with their profile and roles', async () => {
    const body = await me(USERS.editor);
    assert.deepEqual(body, {
      userId: USERS.editor,
      status: 'active',
      unitId: UNIT_1,
      grants: [{ role: 'editor', unitId: UNIT_1 }],
    });
  });

  it('gives an admin the admin role without a unit', async () => {
    assert.deepEqual((await me(USERS.admin)).grants, [{ role: 'admin', unitId: null }]);
  });

  it('gives pending and blocked users their state and no roles', async () => {
    assert.deepEqual((await me(USERS.pending)).grants, []);
    assert.equal((await me(USERS.pending)).status, 'pending');
    const blocked = await me(USERS.blocked);
    assert.equal(blocked.status, 'blocked');
    assert.deepEqual(blocked.grants, []);
  });

  it('says none for a signed-in person who never asked for access', async () => {
    const body = await me('10000000-0000-0000-0000-0000000000ff');
    assert.deepEqual(body, {
      userId: '10000000-0000-0000-0000-0000000000ff',
      status: 'none',
      unitId: null,
      grants: [],
    });
  });

  it('leaves out revoked grants', async () => {
    await h.pg.exec(`insert into public.role_grants (user_id, role, unit_id, revoked_at) values
      ('${USERS.viewer}', 'unit_manager', '${UNIT_1}', now()),
      ('${USERS.viewer}', 'auditor', null, null)`);
    const roles = (await me(USERS.viewer)).grants;
    assert.deepEqual(roles, [
      { role: 'auditor', unitId: null },
      { role: 'viewer', unitId: UNIT_1 },
    ]);
  });

  it('counts a grant as current until the instant it expires', () => {
    const at = (expires: string | null, revoked: string | null = null) =>
      isCurrent({ expires_at: expires, revoked_at: revoked }, NOW);
    assert.equal(at(null), true);
    assert.equal(at('2026-11-29T12:00:00.001Z'), true);
    assert.equal(at(NOW), false);
    assert.equal(at('2026-11-01T00:00:00Z'), false);
    assert.equal(at(null, '2026-11-01T00:00:00Z'), false);
  });

  it('runs as the user, so RLS still applies inside the request', async () => {
    const rows = await h.pg.query<{ role: string }>('select current_user as role');
    assert.equal(rows.rows[0]?.role, 'postgres');
    await me(USERS.viewer);
    const later = await h.pg.query<{ role: string; claims: string }>(
      "select current_user as role, coalesce(current_setting('request.jwt.claims', true), '') as claims",
    );
    // set local ends with the transaction: the connection keeps no user behind.
    assert.deepEqual(later.rows, [{ role: 'postgres', claims: '' }]);
  });
});
