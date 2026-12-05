import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { CUT_NOTE, RESULT_LIMIT } from '../_shared/assistant/messages.ts';
import { runTool, TOOLS, type ToolContext } from '../_shared/assistant/tools.ts';

const ID = '123e4567-e89b-42d3-a456-426614174000';

interface Seen {
  calls: { url: string; auth: string; body: string }[];
}

function setup(status: number, body: unknown): { ctx: ToolContext; seen: Seen } {
  const seen: Seen = { calls: [] };
  const fetcher: typeof fetch = (url, init) => {
    const headers = init?.headers as Record<string, string>;
    seen.calls.push({
      url: typeof url === 'string' ? url : '',
      auth: headers.Authorization ?? '',
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  const env = { url: 'https://p.test', publicKey: 'pk', secretKey: 'sk' };
  return { ctx: { env, token: 'caller-token', fetcher }, seen };
}

const CASES: [string, unknown, string, string][] = [
  ['admin_overview', {}, 'overview/admin', ''],
  [
    'last_approaches',
    { supplier_ids: [ID] },
    'approaches/last',
    JSON.stringify({ suppliers: [ID] }),
  ],
  ['load_control', {}, 'admin-queues/load-control', ''],
  ['addresses_to_check', {}, 'admin-queues/addresses', ''],
];

describe('read tools', () => {
  it('call their api route with the caller token, never the secret key', async () => {
    for (const [name, input, route, body] of CASES) {
      const { ctx, seen } = setup(200, { ok: 1 });
      const out = await runTool(name, input, ctx);
      assert.equal(out.isError, false, name);
      const url = `https://p.test/functions/v1/api/${route}`;
      assert.deepEqual(seen.calls, [{ url, auth: 'Bearer caller-token', body }]);
    }
  });

  it('map 401, 403 and 42501 to the no-data error without the body', async () => {
    const refusals: [number, unknown][] = [
      [401, { secret: 'leak' }],
      [403, { secret: 'leak' }],
      [400, { code: '42501', secret: 'leak' }],
    ];
    for (const [name, input] of CASES) {
      for (const [status, body] of refusals) {
        const { ctx } = setup(status, body);
        const out = await runTool(name, input, ctx);
        assert.equal(out.isError, true);
        assert.ok(!out.content.includes('leak'));
      }
    }
  });

  it('validate last_approaches ids before any call', async () => {
    const { ctx, seen } = setup(200, {});
    const many = Array.from({ length: 21 }, () => ID);
    for (const ids of [[], many, ['nope'], [ID, 5], 'x', undefined]) {
      const out = await runTool('last_approaches', { supplier_ids: ids }, ctx);
      assert.equal(out.isError, true);
    }
    assert.equal(seen.calls.length, 0);
    const twenty = Array.from({ length: 20 }, () => ID);
    assert.equal((await runTool('last_approaches', { supplier_ids: twenty }, ctx)).isError, false);
    assert.deepEqual(
      seen.calls.map((c) => c.body),
      [JSON.stringify({ suppliers: twenty })],
    );
  });

  it('cut long results and mark the cut', async () => {
    const { ctx } = setup(200, { text: 'x'.repeat(RESULT_LIMIT + 10) });
    const out = await runTool('load_control', {}, ctx);
    assert.equal(out.content.length, RESULT_LIMIT + CUT_NOTE.length);
    assert.ok(out.content.endsWith(CUT_NOTE));
  });

  it('are listed with refusal notes', () => {
    assert.equal(TOOLS.length, 12);
    for (const tool of TOOLS.slice(3, 8)) assert.ok(tool.description.includes('refused'));
  });
});
