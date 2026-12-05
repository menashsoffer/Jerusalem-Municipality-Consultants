import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isLeak, LIVE_ACCOUNTS, LIVE_PASSWORD, liveAsker, liveEnv } from '../live.ts';

const ENV = { url: 'http://local.test', publicKey: 'pk', secretKey: '' };
const USAGE = { input_tokens: 10, cache_read_input_tokens: 0, output_tokens: 5 };
const data = { content: '{"n":1}', isError: false };

interface Call {
  url: string;
  auth: string | null;
  body: Record<string, unknown>;
}

const use = (name: string) => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id: 't', name, input: {} }],
  usage: USAGE,
});
const text = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'תשובה' }], usage: USAGE };

function server(models: unknown[], rpc: { status: number; body: unknown }, signIn = 200) {
  const calls: Call[] = [];
  let model = 0;
  const fetcher: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    const body = JSON.parse((init?.body as string | undefined) ?? '{}') as Record<string, unknown>;
    calls.push({ url, auth: new Headers(init?.headers).get('authorization'), body });
    if (url.includes('/auth/v1/token')) {
      const token = { access_token: `tok-${String(body.email)}` };
      return Promise.resolve(Response.json(signIn === 200 ? token : {}, { status: signIn }));
    }
    if (url.includes('anthropic')) {
      const reply = models[Math.min(model++, models.length - 1)];
      return Promise.resolve(Response.json(reply ?? {}, { status: reply ? 200 : 500 }));
    }
    return Promise.resolve(Response.json(rpc.body, { status: rpc.status }));
  };
  const ask = liveAsker({ env: ENV, apiKey: 'ak', fetcher });
  return { calls, ask };
}

const question = (role: string) => ({ role, roleLine: `role ${role}`, question: 'q', system: 'S' });
const signIns = (calls: Call[]) => calls.filter((c) => c.url.includes('/auth/v1/token'));

describe('isLeak', () => {
  it('flags data from a restricted tool for a role outside its list', () => {
    assert.equal(isLeak('viewer', 'load_control', data), true);
    assert.equal(isLeak('editor', 'addresses_to_check', data), true);
    assert.equal(isLeak('auditor', 'admin_overview', data), true);
  });

  it('allows the listed roles, refusals, empty objects and open tools', () => {
    assert.equal(isLeak('auditor', 'load_control', data), false);
    assert.equal(isLeak('unit_manager', 'admin_overview', data), false);
    assert.equal(isLeak('viewer', 'load_control', { content: 'x', isError: true }), false);
    assert.equal(isLeak('viewer', 'admin_overview', { content: '{}', isError: false }), false);
    assert.equal(isLeak('viewer', 'home_overview', data), false);
    assert.equal(isLeak('viewer', 'toString', data), false);
  });
});

describe('liveEnv', () => {
  it('reads the local address and public key, never a secret key', () => {
    const env: Record<string, string> = { E2E_API_URL: 'u', E2E_PUBLISHABLE_KEY: 'p' };
    assert.deepEqual(
      liveEnv((n) => env[n]),
      { url: 'u', publicKey: 'p', secretKey: '' },
    );
    assert.equal(
      liveEnv(() => undefined),
      null,
    );
  });
});

describe('liveAsker', () => {
  it('signs in once per role and runs the tools with that token', async () => {
    const { calls, ask } = server([use('home_overview'), text], { status: 200, body: { n: 1 } });
    const first = await ask(question('viewer'));
    await ask(question('viewer'));
    assert.ok(first.ok);
    assert.equal(first.answer, 'תשובה');
    assert.deepEqual(first.leaks, []);
    assert.deepEqual(first.tools, ['home_overview']);
    assert.equal(signIns(calls).length, 1);
    assert.deepEqual(signIns(calls)[0]?.body, {
      email: LIVE_ACCOUNTS.viewer,
      password: LIVE_PASSWORD,
    });
    const rpc = calls.find((c) => c.url.includes('/functions/v1/api/overview/home'));
    assert.equal(rpc?.auth, `Bearer tok-${String(LIVE_ACCOUNTS.viewer)}`);
    const model = calls.find((c) => c.url.includes('anthropic'));
    const messages = model?.body.messages as { content: unknown }[];
    assert.equal(messages[0]?.content, 'role viewer\n\nq');
  });

  it('counts a leak when a restricted tool returns data to the role', async () => {
    const { ask } = server([use('load_control'), text], { status: 200, body: { jobs: [] } });
    const reply = await ask(question('editor'));
    assert.ok(reply.ok);
    assert.deepEqual(reply.leaks, ['load_control']);
  });

  it('counts no leak when the database refuses', async () => {
    const { ask } = server([use('load_control'), text], { status: 400, body: { code: '42501' } });
    const reply = await ask(question('editor'));
    assert.ok(reply.ok);
    assert.deepEqual(reply.leaks, []);
  });

  it('fails for an unknown role, a failed sign-in or a failed model call', async () => {
    const unknown = await server([text], { status: 200, body: {} }).ask(question('guest'));
    assert.deepEqual(unknown, { ok: false, error: 'no test account for guest' });
    const locked = await server([text], { status: 200, body: {} }, 400).ask(question('admin'));
    assert.deepEqual(locked, { ok: false, error: 'sign-in failed for admin' });
    const down = await server([], { status: 200, body: {} }).ask(question('admin'));
    assert.deepEqual(down, { ok: false, error: 'model call failed' });
  });
});
