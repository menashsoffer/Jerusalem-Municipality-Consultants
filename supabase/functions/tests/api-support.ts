// Test harness for the api function: the real migrations in PGlite, the real app, and
// tokens signed with a key made for the test, so the token check runs as in production.
import type { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { Kysely, PGliteDialect } from 'kysely';

import { createApp } from '../api/app.ts';
import { verifier } from '../api/server/auth.ts';
import type { Database } from '../api/server/database.ts';
import { ACCESS_FIXTURE } from '../../tests/access-fixture.ts';
import { as, migratedDatabase } from '../../tests/pglite.ts';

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
  return harnessOn(pg);
}

const apps = new WeakMap<PGlite, Promise<Harness>>();

/**
 * The app over a database a test already holds, made once per database (its close() closes
 * that database too).
 */
export function harnessOn(pg: PGlite): Promise<Harness> {
  const known = apps.get(pg);
  if (known) return known;
  const made = newHarness(pg);
  apps.set(pg, made);
  return made;
}

async function newHarness(pg: PGlite): Promise<Harness> {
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

const KEYED = /^(invalid|reason):/u;

export interface SqlCall {
  readonly sql: string;
  readonly args: unknown[];
}
export interface RouteCall {
  readonly path: string;
  readonly body: unknown;
}

/** What an old SQL function did as `user`: 'ok', its `invalid:`/`reason:` key, or its SQL code. */
export async function sqlOutcome(h: Harness, user: string, call: SqlCall) {
  try {
    await as(h.pg, user, () => h.pg.query(call.sql, call.args));
    return 'ok';
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    return KEYED.test(message) ? message : String(code);
  }
}

/** What the route did, in the same terms: 'ok', its key, or the SQL code it answered with. */
export async function routeOutcome(h: Harness, user: string, call: RouteCall) {
  const init = { method: 'POST', body: JSON.stringify(call.body) };
  const response = await h.request(call.path, await h.token(user), init);
  if (response.ok) return 'ok';
  const { code, message } = (await response.json()) as { code: string; message: string };
  return KEYED.test(message) ? message : code;
}

/**
 * Posts to a route as `user` (null: no token) and answers its body. A refusal throws as the
 * old SQL function did, with the answer's message and SQL code, so SQL tests that moved to
 * the route keep their assertions.
 */
export async function post(h: Harness, user: string | null, call: RouteCall) {
  const init = { method: 'POST', body: JSON.stringify(call.body) };
  const token = user === null ? undefined : await h.token(user);
  return answerOf(await h.request(call.path, token, init));
}

/**
 * Posts as the user that as() (supabase/tests/pglite.ts) set on this connection, or with no
 * token when none is, so a SQL test's `as(db, user, ...)` blocks keep their meaning.
 */
export async function postAsSession(pg: PGlite, call: RouteCall) {
  return post(await harnessOn(pg), await sessionUser(pg), call);
}

/** A GET route as the user that as() set, answered like postAsSession(). */
export async function getAsSession(pg: PGlite, path: string) {
  return get(await harnessOn(pg), await sessionUser(pg), path);
}

async function sessionUser(pg: PGlite): Promise<string | null> {
  const { rows } = await pg.query<{ sub: string | null }>(
    "select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub' as sub",
  );
  return rows[0]?.sub ?? null;
}

/** A GET route as `user`, answered like post(). */
export async function get(h: Harness, user: string | null, path: string) {
  return answerOf(await h.request(path, user === null ? undefined : await h.token(user)));
}

async function answerOf(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const answer: unknown = await response.json();
  if (response.ok) return answer;
  const { code, message } = answer as { code: string; message: string };
  throw Object.assign(new Error(message), { code });
}
