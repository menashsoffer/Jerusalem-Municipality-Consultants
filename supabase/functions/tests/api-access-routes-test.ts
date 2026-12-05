import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, USERS } from '../../tests/access-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// What the access routes check before any SQL: a token and the shape of the body, and how a
// refusal from the database is answered.

const ID = '41000000-0000-0000-0000-0000000000ff';
const PATHS = [
  '/profiles/decide',
  '/grants',
  '/grants/revoke',
  '/changes/decide',
  '/changes/cancel',
];
const BAD: [string, unknown][] = [
  ['/profiles/decide', { user: 'nope', decision: 'active' }],
  ['/profiles/decide', { user: ID, decision: 5 }],
  ['/profiles/decide', { user: ID, decision: 'active', extra: 1 }],
  ['/grants', { user: ID }],
  ['/grants', { user: ID, role: 'viewer', unit: 'nope' }],
  ['/grants', { user: ID, role: 'viewer', unit: UNIT_1, extra: 1 }],
  ['/grants/revoke', {}],
  ['/grants/revoke', { grant: 'nope' }],
  ['/changes/decide', { request: ID }],
  ['/changes/decide', { request: ID, approve: 'yes' }],
  ['/changes/decide', { request: ID, approve: true, note: 5 }],
  ['/changes/cancel', { request: ID, extra: 1 }],
];

describe('access routes', () => {
  let h: Harness;
  const post = (path: string, token: string | undefined, body: unknown) =>
    h.request(`/access${path}`, token, { method: 'POST', body: JSON.stringify(body) });
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  it('refuses a request without a token', async () => {
    for (const path of PATHS) assert.equal((await post(path, undefined, {})).status, 401, path);
  });

  it('answers 400 for a bad body or an unknown field', async () => {
    const token = await h.token(USERS.admin);
    for (const [path, body] of BAD) {
      assert.equal((await post(path, token, body)).status, 400, `${path} ${JSON.stringify(body)}`);
    }
    const notJson = { method: 'POST', body: '{' };
    assert.equal((await h.request('/access/grants/revoke', token, notJson)).status, 400);
  });

  it('maps a refusal to 403, a bad decision to 400 and a keyed refusal to its key', async () => {
    const admin = await h.token(USERS.admin);
    const viewer = await h.token(USERS.viewer);
    const profile = { user: USERS.pending, decision: 'active' };
    assert.equal((await post('/profiles/decide', viewer, profile)).status, 403);
    assert.equal(
      (await post('/profiles/decide', admin, { ...profile, decision: 'x' })).status,
      400,
    );
    const keyed = await post('/profiles/decide', admin, {
      ...profile,
      decision: 'rejected',
      note: 'x',
    });
    assert.equal(keyed.status, 400);
    assert.match(((await keyed.json()) as { message: string }).message, /^invalid:/u);
    assert.equal((await post('/grants/revoke', viewer, { grant: ID })).status, 403);
    assert.equal((await post('/changes/cancel', viewer, { request: ID })).status, 403);
    const decision = { request: ID, approve: true };
    assert.equal((await post('/changes/decide', admin, decision)).status, 403);
  });

  it('answers a grant with its id and a decided profile with 204', async () => {
    const admin = await h.token(USERS.admin);
    const grant = await post('/grants', admin, {
      user: USERS.otherViewer,
      role: 'editor',
      unit: UNIT_1,
    });
    assert.equal(grant.status, 200);
    assert.match(((await grant.json()) as { grant_id: string }).grant_id, /^[0-9a-f-]{36}$/u);
    const profile = { user: USERS.pending, decision: 'active', note: null };
    assert.equal((await post('/profiles/decide', admin, profile)).status, 204);
  });
});
