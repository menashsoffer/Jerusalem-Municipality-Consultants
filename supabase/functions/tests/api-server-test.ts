import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Kysely, sql } from 'kysely';
import type { Sql } from 'postgres';
import { z } from 'zod';

import type { Database } from '../api/server/database.ts';
import { apiEnv } from '../api/server/env.ts';
import { ApiError, output, toFailure } from '../api/server/errors.ts';
import { postgresDialect, postgresPool } from '../api/server/postgres.ts';

function sqlError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

describe('api failure answers', () => {
  it('keeps the invalid: and reason: keys the site reads, with PostgREST statuses', () => {
    assert.deepEqual(toFailure(sqlError('22023', 'invalid:phone')), {
      status: 400,
      code: '22023',
      message: 'invalid:phone',
    });
    assert.equal(toFailure(sqlError('P0001', 'reason:closed')).message, 'reason:closed');
    assert.equal(toFailure(sqlError('23505', 'reason:duplicate')).status, 409);
    assert.equal(toFailure(sqlError('P0002', 'reason:gone')).status, 404);
  });

  it('hides any other database message', () => {
    const refused = toFailure(sqlError('42501', 'permission denied for table profiles'));
    assert.deepEqual(refused, { status: 403, code: '42501', message: 'Not authorized' });
    const rule = toFailure(sqlError('23514', 'violates check constraint "role_grants_check1"'));
    assert.equal(rule.message, 'Request refused');
    const unknown = toFailure(sqlError('XX000', 'internal detail'));
    assert.deepEqual(unknown, { status: 500, code: 'server', message: 'system' });
  });

  it('answers 500 for plain errors and errors with a non-SQL code', () => {
    assert.equal(toFailure(new Error('boom')).status, 500);
    assert.equal(toFailure(sqlError('ECONNRESET', 'reset')).status, 500);
    assert.equal(toFailure('not an error').status, 500);
  });

  it('answers 400 for bad input and passes our own errors through', () => {
    const parsed = z.object({ id: z.string() }).strict().safeParse({ id: 1 });
    assert.equal(parsed.success, false);
    assert.equal(toFailure(parsed.error).status, 400);
    const own = new ApiError({ status: 422, code: 'x', message: 'reason:x' });
    assert.equal(toFailure(own), own);
  });

  it('treats an answer that does not match its schema as our fault', () => {
    const schema = z.object({ id: z.string() }).strict();
    assert.deepEqual(output(schema, { id: 'a' }), { id: 'a' });
    assert.throws(
      () => output(schema, { id: 'a', secret: 'b' }),
      (error: unknown) => {
        return error instanceof ApiError && error.status === 500;
      },
    );
  });
});

describe('api settings', () => {
  it('needs both the project URL and the database URL', () => {
    const read = (values: Record<string, string>) => (name: string) => values[name];
    assert.deepEqual(apiEnv(read({ SUPABASE_URL: 'https://p.test/', SUPABASE_DB_URL: 'pg' })), {
      url: 'https://p.test',
      dbUrl: 'pg',
      issuer: 'https://p.test/auth/v1',
    });
    assert.equal(apiEnv(read({ SUPABASE_URL: 'https://p.test' })), null);
    assert.equal(apiEnv(read({ SUPABASE_DB_URL: 'pg' })), null);
  });

  it('expects the host address as issuer only in the local stack', () => {
    const read = (values: Record<string, string>) => (name: string) => values[name];
    const local = { SUPABASE_URL: 'http://kong:8000', SUPABASE_DB_URL: 'pg' };
    const port = { SUPABASE_INTERNAL_HOST_PORT: '54321' };
    assert.equal(apiEnv(read({ ...local, ...port }))?.issuer, 'http://127.0.0.1:54321/auth/v1');
    assert.equal(apiEnv(read(local))?.issuer, 'http://kong:8000/auth/v1');
    const hosted = { SUPABASE_URL: 'https://p.test', SUPABASE_DB_URL: 'pg', ...port };
    assert.equal(apiEnv(read(hosted))?.issuer, 'https://p.test/auth/v1');
    const odd = { ...local, SUPABASE_INTERNAL_HOST_PORT: '1/x' };
    assert.equal(apiEnv(read(odd))?.issuer, 'http://kong:8000/auth/v1');
  });
});

function fakeSql() {
  const calls: { text: string; parameters: unknown[] }[] = [];
  let released = 0;
  let ended = 0;
  const reserved = {
    unsafe: (text: string, parameters: unknown[]) => {
      calls.push({ text, parameters });
      return Promise.resolve(Object.assign([{ one: 1 }], { command: 'SELECT', count: 1 }));
    },
    release: () => {
      released += 1;
    },
  };
  const client = {
    reserve: () => Promise.resolve(reserved),
    end: () => {
      ended += 1;
      return Promise.resolve();
    },
  } as unknown as Sql;
  return { client, calls, released: () => released, ended: () => ended };
}

describe('api postgres driver', () => {
  it('runs Kysely queries on one reserved connection and releases it', async () => {
    const fake = fakeSql();
    const db = new Kysely<Database>({ dialect: postgresDialect(fake.client) });
    const result = await sql<{ one: number }>`select ${1} as one`.execute(db);
    assert.deepEqual(result.rows, [{ one: 1 }]);
    assert.deepEqual(fake.calls, [{ text: 'select $1 as one', parameters: [1] }]);
    assert.equal(fake.released(), 1);
    await db.destroy();
    assert.equal(fake.ended(), 1);
  });

  it('exposes the pool Kysely expects', () => {
    const pool = postgresPool(fakeSql().client);
    assert.deepEqual(pool.options, {});
  });
});
