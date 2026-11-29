import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SignJWT } from 'jose';

import { USERS } from '../../tests/access-fixture.ts';
import { bearer, projectKeys } from '../api/server/auth.ts';
import { harness, ISSUER, NOW, signer, type Harness } from './api-support.ts';

const SECONDS = Math.floor(Date.parse(NOW) / 1000);

describe('api token check', () => {
  let h: Harness;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  async function status(token?: string): Promise<number> {
    return (await h.request('/me', token)).status;
  }

  it('refuses a request without a token, or with a malformed header', async () => {
    assert.equal(await status(), 401);
    const response = await h.request('/me', undefined, { headers: { authorization: 'Basic x' } });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { code: 'unauthorized', message: 'Sign in required' });
  });

  it('refuses a token signed with another key', async () => {
    const stranger = await signer('test-key');
    assert.equal(await status(await stranger.sign({ sub: USERS.admin })), 401);
  });

  it('refuses an expired token, a wrong issuer and a wrong audience', async () => {
    assert.equal(await status(await h.token(USERS.admin, { exp: SECONDS - 1 })), 401);
    assert.equal(await status(await h.token(USERS.admin, { iss: 'https://evil.test' })), 401);
    assert.equal(await status(await h.token(USERS.admin, { aud: 'anon' })), 401);
  });

  it('refuses an anon token and a token without a subject', async () => {
    assert.equal(await status(await h.token(USERS.admin, { role: 'anon' })), 401);
    assert.equal(await status(await h.keys.sign({ email: 'x@example.test' })), 401);
  });

  it('refuses a token signed with a shared secret (algorithm not allowed)', async () => {
    const forged = await new SignJWT({ sub: USERS.admin, role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256', kid: 'test-key' })
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setExpirationTime(SECONDS + 60)
      .sign(new TextEncoder().encode('a-secret-anyone-could-guess-123456'));
    assert.equal(await status(forged), 401);
  });

  it('answers a preflight without a token, with CORS headers', async () => {
    const response = await h.request('/me', undefined, {
      method: 'OPTIONS',
      headers: { origin: 'https://site.test', 'access-control-request-method': 'GET' },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
  });

  it('gives every answer a request id, and 404 for an unknown path', async () => {
    const response = await h.request('/nothing-here', await h.token(USERS.admin));
    assert.equal(response.status, 404);
    assert.match(response.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/u);
  });

  it('refuses a body over 100KB before reading it', async () => {
    const response = await h.request('/me', await h.token(USERS.admin), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(101 * 1024) }),
    });
    assert.equal(response.status, 413);
  });
});

describe('api token helpers', () => {
  it('reads only a well-formed bearer header', () => {
    assert.equal(bearer('Bearer abc.def'), 'abc.def');
    assert.equal(bearer('bearer abc'), 'abc');
    assert.equal(bearer('Bearer'), null);
    assert.equal(bearer(undefined), null);
  });

  it('points at the project signing keys', () => {
    assert.equal(typeof projectKeys('https://db.test'), 'function');
  });
});
