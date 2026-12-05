import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { runTool, type ToolContext } from '../_shared/assistant/tools.ts';
import { waitingItems } from '../_shared/assistant/waiting.ts';

const HOME = { active_suppliers: 5, my_open_requests: 2, requests_to_award: 0, lapsed: [] };
const ADMIN = { users_pending: 3, identifiers_pending: 7, addresses_not_found: 1 };
const ADMIN_KEYS = ['users_pending', 'identifiers_pending', 'addresses_not_found'];

interface Reply {
  readonly status: number;
  readonly body: unknown;
}

function setup(home: Reply, admin: Reply): { ctx: ToolContext; calls: string[]; auth: string[] } {
  const calls: string[] = [];
  const auth: string[] = [];
  const fetcher: typeof fetch = (url, init) => {
    const path = typeof url === 'string' ? url : '';
    calls.push(path);
    auth.push((init?.headers as Record<string, string>).Authorization ?? '');
    const reply = path.endsWith('overview/admin') ? admin : home;
    return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.status }));
  };
  const env = { url: 'https://p.test', publicKey: 'pk', secretKey: 'sk' };
  return { ctx: { env, token: 'caller-token', fetcher }, calls, auth };
}

const items = (content: string): { key: string; count: number; page: string }[] =>
  (JSON.parse(content) as { items: { key: string; count: number; page: string }[] }).items;

describe('waiting_for_me', () => {
  it('calls both overviews with the caller token, never the secret key', async () => {
    const { ctx, calls, auth } = setup({ status: 200, body: HOME }, { status: 200, body: ADMIN });
    const out = await runTool('waiting_for_me', {}, ctx);
    assert.equal(out.isError, false);
    assert.deepEqual(calls.sort(), [
      'https://p.test/functions/v1/api/overview/admin',
      'https://p.test/functions/v1/api/overview/home',
    ]);
    assert.deepEqual(auth, ['Bearer caller-token', 'Bearer caller-token']);
  });

  it('lists the admin counters with their pages for an admin', async () => {
    const { ctx } = setup({ status: 200, body: HOME }, { status: 200, body: ADMIN });
    const out = await runTool('waiting_for_me', {}, ctx);
    assert.deepEqual(items(out.content), [
      { key: 'requests_to_award', count: 0, page: '#/engagement' },
      { key: 'my_open_requests', count: 2, page: '#/engagement' },
      { key: 'users_pending', count: 3, page: '#/users' },
      { key: 'identifiers_pending', count: 7, page: '#/identifiers' },
      { key: 'addresses_not_found', count: 1, page: '#/addresses' },
    ]);
  });

  it('gives a viewer no admin-only counter', async () => {
    const { ctx } = setup({ status: 200, body: HOME }, { status: 200, body: {} });
    const out = await runTool('waiting_for_me', {}, ctx);
    const keys = items(out.content).map((i) => i.key);
    assert.deepEqual(keys, ['requests_to_award', 'my_open_requests']);
    for (const key of ADMIN_KEYS) assert.ok(!out.content.includes(key));
  });

  it('maps a refusal of either overview to the no-data error without the body', async () => {
    const refused = [
      { status: 401, body: { secret: 'leak' } },
      { status: 403, body: { secret: 'leak' } },
      { status: 400, body: { code: '42501', secret: 'leak' } },
    ];
    const ok = { status: 200, body: HOME };
    for (const bad of refused) {
      for (const [home, admin] of [
        [bad, ok],
        [ok, bad],
      ] as const) {
        const out = await runTool('waiting_for_me', {}, setup(home, admin).ctx);
        assert.equal(out.isError, true);
        assert.equal(out.content, 'הנתונים אינם זמינים למשתמש הזה');
      }
    }
  });

  it('rejects input that is not an object without any call', async () => {
    const { ctx, calls } = setup({ status: 200, body: HOME }, { status: 200, body: ADMIN });
    const out = await runTool('waiting_for_me', 'x', ctx);
    assert.equal(out.isError, true);
    assert.deepEqual(calls, []);
  });
});

describe('waitingItems', () => {
  it('skips missing, negative and non-integer counters', () => {
    const home = { my_open_requests: -1, requests_to_award: 1.5 };
    assert.deepEqual(waitingItems({ users_pending: '3' }, home), []);
    assert.deepEqual(waitingItems(null, ['x']), []);
  });
});
