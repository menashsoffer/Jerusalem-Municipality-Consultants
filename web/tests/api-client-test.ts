// The api Edge Function client (data/api.ts), against a stubbed fetch.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { api } from '../src/data/api.ts';
import { DataError } from '../src/data/client.ts';
import * as rpc from '../src/data/rpc.ts';
import { z } from '../src/data/zod.ts';

const TOKEN = 'token-1';
const count = z.object({ count: z.number() });
const noPause = () => Promise.resolve();

function replies(...answers: (() => Response | Promise<Response>)[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: input instanceof Request ? input.url : input.toString(), init });
    const next = answers.shift();
    if (!next) throw new Error('no reply left');
    return Promise.resolve(next());
  };
  return { calls, deps: { fetcher, pause: noPause } };
}

beforeEach(() => {
  rpc.setAdminSession({ token: TOKEN, exp: Date.now() + 3_600_000, refresh: null });
});
afterEach(() => {
  rpc.setAdminSession(null);
});

describe('api client', () => {
  it('posts the body with the session token and checks the answer', async () => {
    const { calls, deps } = replies(() => Response.json({ count: 2 }));
    const body = { request: 'r1', respondBy: '2026-12-03', reason: 'ביקשו' };
    assert.deepEqual(await api({ path: 'approaches/extend', body }, count, deps), { count: 2 });
    assert.match(calls[0]?.url ?? '', /\/functions\/v1\/api\/approaches\/extend$/u);
    const headers = new Headers(calls[0]?.init?.headers);
    assert.equal(headers.get('authorization'), `Bearer ${TOKEN}`);
    assert.equal(calls[0]?.init?.body, JSON.stringify(body));
  });

  it('sends a read as GET with its fields in the query string', async () => {
    const { calls, deps } = replies(
      () => Response.json([]),
      () => Response.json([]),
    );
    const cases = z.array(z.never());
    await api({ path: 'admin-queues/error-cases', body: { days: 30 } }, cases, deps);
    await api({ path: 'admin-queues/error-cases', body: { days: null } }, cases, deps);
    assert.match(calls[0]?.url ?? '', /\/api\/admin-queues\/error-cases\?days=30$/u);
    assert.equal(calls[0]?.init?.method, 'GET');
    assert.equal(calls[0].init.body, undefined);
    assert.match(calls[1]?.url ?? '', /\/api\/admin-queues\/error-cases$/u);
  });

  it('reads 204 as null and refuses an answer of the wrong shape', async () => {
    const { deps } = replies(
      () => new Response(null, { status: 204 }),
      () => Response.json({ count: 'x' }),
      () => new Response('not json', { status: 200 }),
    );
    const award = { path: 'approaches/award' as const, body: {} };
    assert.equal(await api(award, z.null(), deps), null);
    await assert.rejects(api(award, count, deps), { name: 'ZodError' });
    await assert.rejects(api(award, count, deps), (e) => e instanceof DataError && e.status === 0);
  });

  it('keeps the reason of a refusal and the request it came from', async () => {
    const { deps } = replies(() =>
      Response.json({ code: '22023', message: 'reason:no_thresholds' }, { status: 400 }),
    );
    const error: unknown = await api({ path: 'approaches/award', body: {} }, z.null(), deps).catch(
      (e: unknown) => e,
    );
    assert.ok(error instanceof DataError);
    assert.equal(error.kind, 'reason');
    assert.equal((error as unknown as { request: string }).request, 'approaches/award');
  });

  it('sends a read once more after a failure that may pass, and a write never', async () => {
    const down = () => Response.json({ code: '', message: '' }, { status: 503 });
    const read = replies(down, () => Response.json([]));
    assert.deepEqual(
      await api({ path: 'approaches/list', body: {} }, z.array(z.never()), read.deps),
      [],
    );
    assert.equal(read.calls.length, 2);
    const write = replies(down);
    await assert.rejects(api({ path: 'approaches/record', body: {} }, count, write.deps));
    assert.equal(write.calls.length, 1);
  });

  it('reports a request that never got an answer', async () => {
    const offline = replies(() => Promise.reject(new TypeError('Failed to fetch')));
    await assert.rejects(
      api({ path: 'approaches/last', body: {} }, count, offline.deps),
      (e) => e instanceof DataError && e.status === 0,
    );
  });
});
