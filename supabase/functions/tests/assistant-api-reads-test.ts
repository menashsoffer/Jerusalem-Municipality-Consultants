import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { runTool, type ToolContext } from '../_shared/assistant/tools.ts';
import { callApi } from '../_shared/http/api.ts';

// The assistant's reads through the api function (#344): the route, the method, the body and
// the caller's own token; never the secret key.

const ID = '123e4567-e89b-42d3-a456-426614174000';
const ENV = { url: 'https://p.test', publicKey: 'pk', secretKey: 'sk' };

interface Seen {
  url: string;
  method: string;
  auth: string;
  body: string | undefined;
}

function setup(status: number, reply: string): { ctx: ToolContext; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetcher: typeof fetch = (url, init) => {
    const headers = init?.headers as Record<string, string>;
    seen.push({
      url: typeof url === 'string' ? url : '',
      method: init?.method ?? '',
      auth: headers.Authorization ?? '',
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    return Promise.resolve(new Response(reply === '' ? null : reply, { status }));
  };
  return { ctx: { env: ENV, token: 'caller-token', fetcher }, seen };
}

describe('assistant reads through the api function', () => {
  it('reads the home overview with a GET as the caller', async () => {
    const { ctx, seen } = setup(200, '{"active_suppliers":3}');
    const out = await runTool('home_overview', {}, ctx);
    assert.equal(out.isError, false);
    assert.deepEqual(seen, [
      {
        url: 'https://p.test/functions/v1/api/overview/home',
        method: 'GET',
        auth: 'Bearer caller-token',
        body: undefined,
      },
    ]);
  });

  it('reads a supplier page with the route body', async () => {
    const { ctx, seen } = setup(200, '{"id":"x"}');
    const out = await runTool('supplier_detail', { supplier_id: ID }, ctx);
    assert.equal(out.isError, false);
    const [call] = seen;
    assert.ok(call);
    assert.equal(call.url, 'https://p.test/functions/v1/api/suppliers/detail');
    assert.equal(call.method, 'POST');
    assert.equal(call.body, JSON.stringify({ supplier: ID }));
  });

  it('hides a refused answer behind the no-data error', async () => {
    const { ctx } = setup(403, '{"code":"42501","message":"secret"}');
    const out = await runTool('home_overview', {}, ctx);
    assert.equal(out.isError, true);
    assert.ok(!out.content.includes('secret'));
  });
});

describe('callApi', () => {
  it('answers an empty body as null', async () => {
    const { ctx } = setup(204, '');
    const result = await callApi(
      ENV,
      { path: 'overview/search', body: {}, token: 't' },
      ctx.fetcher,
    );
    assert.deepEqual(result, { status: 204, body: null });
  });

  it('answers 503 when the call fails or the answer is not JSON', async () => {
    const down: typeof fetch = () => Promise.reject(new Error('down'));
    const call = { path: 'overview/home', method: 'GET' as const, token: 't' };
    assert.deepEqual(await callApi(ENV, call, down), { status: 503, body: null });
    const { ctx } = setup(200, 'not json');
    assert.deepEqual(await callApi(ENV, call, ctx.fetcher), { status: 503, body: null });
  });
});
