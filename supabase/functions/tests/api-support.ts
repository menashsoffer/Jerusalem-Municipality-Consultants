// Test harness for the api function: the real migrations in PGlite, the real app, and
// tokens signed with a key made for the test, so the token check runs as in production.
import type { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { Kysely, PGliteDialect } from 'kysely';

import { createApp } from '../api/app.ts';
import { verifier } from '../api/server/auth.ts';
import type { Database } from '../api/server/database.ts';
import { ACCESS_FIXTURE } from '../../tests/access-fixture.ts';
import { migratedDatabase } from '../../tests/pglite.ts';

export const ISSUER = 'https://db.test/auth/v1';
export const NOW = '2026-11-29T12:00:00.000Z';
const NOW_SECONDS = Math.floor(Date.parse(NOW) / 1000);

export interface Signer {
  readonly jwks: { keys: JWK[] };
  sign(claims: Record<string, unknown>): Promise<string>;
}

export async function signer(kid = 'test-key'): Promise<Signer> {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid, alg: 'ES256' };
  return {
    jwks: { keys: [jwk] },
    sign: (claims) =>
      new SignJWT({
        role: 'authenticated',
        aud: 'authenticated',
        iss: ISSUER,
        iat: NOW_SECONDS - 60,
        exp: NOW_SECONDS + 3600,
        ...claims,
      })
        .setProtectedHeader({ alg: 'ES256', kid })
        .sign(privateKey),
  };
}

export interface Harness {
  readonly pg: PGlite;
  readonly keys: Signer;
  readonly logged: { requestId: string; status: number; code: string }[];
  request(path: string, token?: string, init?: RequestInit): Promise<Response>;
  token(user: string, extra?: Record<string, unknown>): Promise<string>;
  close(): Promise<void>;
}

/** The app over a migrated database holding `fixture` (the access fixture by default). */
export async function harness(fixture = ACCESS_FIXTURE): Promise<Harness> {
  const pg = await migratedDatabase();
  await pg.exec(fixture);
  const keys = await signer();
  const logged: Harness['logged'] = [];
  const db = new Kysely<Database>({ dialect: new PGliteDialect({ pglite: pg }) });
  const app = createApp({
    db,
    verify: verifier({
      keys: createLocalJWKSet(keys.jwks),
      issuer: ISSUER,
      now: () => new Date(NOW),
    }),
    now: () => NOW,
    log: (entry) => logged.push(entry),
  });
  return {
    pg,
    keys,
    logged,
    request: (path, token, init = {}) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('authorization', `Bearer ${token}`);
      return Promise.resolve(app.request(`/api${path}`, { ...init, headers }));
    },
    token: (user, extra = {}) => keys.sign({ sub: user, email: `${user}@example.test`, ...extra }),
    close: () => db.destroy(),
  };
}
