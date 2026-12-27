import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { HELP_PACK } from '../_shared/assistant/help-pack.ts';
import { QUOTA_MESSAGES, TOOL_RULES } from '../_shared/assistant/messages.ts';
import { handle, type Context } from '../assistant/index.ts';
import { subject } from '../assistant/turn.ts';

const ENV = { url: 'https://project.test', publicKey: 'pk', secretKey: 'sk' };
const USER = '10000000-0000-0000-0000-000000000001';
const segment = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const TOKEN = `${segment({ alg: 'none' })}.${segment({ sub: USER })}.sig`;
const USAGE = {
  input_tokens: 1000,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 2000,
  output_tokens: 500,
};

interface Call {
  url: string;
  auth: string | null;
  apikey: string | null;
  body: Record<string, unknown>;
}

interface World {
  quota: { status: number; body: unknown };
  model: () => Promise<Response>;
  log: number;
  calls: Call[];
  roles: { status: number; body: unknown };
}

const GOOD_REPLY = { content: [{ type: 'text', text: 'תשובה' }], usage: USAGE };

function world(
  quota: World['quota'],
  model?: World['model'],
  log = 201,
): World & { fetcher: typeof fetch } {
  const w: World = {
    quota,
    model: model ?? (() => Promise.resolve(Response.json(GOOD_REPLY))),
    log,
    calls: [],
    roles: { status: 200, body: [{ role: 'admin' }] },
  };
  const fetcher: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    const headers = new Headers(init?.headers);
    const body = JSON.parse((init?.body as string | undefined) ?? '{}') as Record<string, unknown>;
    w.calls.push({ url, auth: headers.get('authorization'), apikey: headers.get('apikey'), body });
    if (url.includes('api.anthropic.com')) return w.model();
    if (url.endsWith('rpc/assistant_quota')) {
      return Promise.resolve(Response.json(w.quota.body, { status: w.quota.status }));
    }
    if (url.includes('/role_grants?')) {
      return Promise.resolve(Response.json(w.roles.body, { status: w.roles.status }));
    }
    return Promise.resolve(Response.json([{ id: 'r1' }], { status: w.log }));
  };
  return Object.assign(w, { fetcher });
}

const ALLOWED = { status: 200, body: [{ allowed: true, reason: null }] };
const denied = (reason: string) => ({ status: 200, body: [{ allowed: false, reason }] });

function ctx(fetcher: typeof fetch): Context {
  return { env: ENV, apiKey: 'anthropic-key', fetcher };
}

function post(body: unknown, token: string | null = TOKEN): Request {
  return new Request('https://fn.test', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const modelCalls = (calls: Call[]) => calls.filter((c) => c.url.includes('anthropic'));

describe('assistant: validation', () => {
  it('answers 400 and calls nothing for a bad request', async () => {
    const bad: Request[] = [
      new Request('https://fn.test', { method: 'GET' }),
      post('not json'),
      post([]),
      post({}),
      post({ question: 5 }),
      post({ question: '' }),
      post({ question: 'x'.repeat(1001) }),
    ];
    for (const request of bad) {
      const w = world(ALLOWED);
      const response = await handle(request, ctx(w.fetcher));
      assert.equal(response.status, 400);
      assert.equal(w.calls.length, 0);
    }
  });

  it('accepts exactly 1,000 characters', async () => {
    const w = world(ALLOWED);
    const response = await handle(post({ question: 'x'.repeat(1000) }), ctx(w.fetcher));
    assert.equal(response.status, 200);
  });

  it('answers 401 without a token, and when the quota call says 401', async () => {
    const w = world(ALLOWED);
    assert.equal((await handle(post({ question: 'q' }, null), ctx(w.fetcher))).status, 401);
    assert.equal(w.calls.length, 0);
    const rejected = world({ status: 401, body: { message: 'JWT expired' } });
    assert.equal((await handle(post({ question: 'q' }), ctx(rejected.fetcher))).status, 401);
    assert.equal(modelCalls(rejected.calls).length, 0);
  });

  it('answers 502 when the quota call fails otherwise', async () => {
    const w = world({ status: 500, body: null });
    assert.equal((await handle(post({ question: 'q' }), ctx(w.fetcher))).status, 502);
    assert.equal(modelCalls(w.calls).length, 0);
  });

  it('answers 503 without configuration and answers preflight', async () => {
    const w = world(ALLOWED);
    const bare = { env: null, apiKey: undefined, fetcher: w.fetcher };
    assert.equal((await handle(post({ question: 'q' }), bare)).status, 503);
    const options = new Request('https://fn.test', { method: 'OPTIONS' });
    assert.equal((await handle(options, bare)).status, 204);
  });
});

describe('assistant: quota', () => {
  it('answers 403 for a non-admin and never calls the model', async () => {
    const w = world(denied('role'));
    const response = await handle(post({ question: 'q' }), ctx(w.fetcher));
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: QUOTA_MESSAGES.role });
    assert.equal(modelCalls(w.calls).length, 0);
    assert.equal(w.calls.length, 1);
    assert.equal(w.calls[0]?.auth, `Bearer ${TOKEN}`);
    assert.equal(w.calls[0].apikey, 'pk');
  });

  it('answers 429 with a message per reason', async () => {
    const messages = new Set<unknown>();
    for (const reason of ['daily_limit', 'monthly_cap']) {
      const w = world(denied(reason));
      const response = await handle(post({ question: 'q' }), ctx(w.fetcher));
      assert.equal(response.status, 429);
      const body = (await response.json()) as { error: string };
      assert.equal(body.error, QUOTA_MESSAGES[reason]);
      messages.add(body.error);
      assert.equal(modelCalls(w.calls).length, 0);
    }
    assert.equal(messages.size, 2);
  });

  it('answers 403 for an unknown reason', async () => {
    const w = world(denied('other'));
    assert.equal((await handle(post({ question: 'q' }), ctx(w.fetcher))).status, 403);
  });
});

describe('assistant: answer', () => {
  it('returns the answer and logs one row with the secret key', async () => {
    const w = world(ALLOWED);
    const response = await handle(post({ question: 'מה זה?' }), ctx(w.fetcher));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { answer: 'תשובה', proposals: [], turn: 'r1' });
    const [quota, roles, model, log, ...rest] = w.calls;
    assert.equal(rest.length, 0);
    assert.equal(quota?.url, 'https://project.test/rest/v1/rpc/assistant_quota');
    assert.ok(roles?.url.includes('/role_grants?'));
    assert.equal(model?.apikey, null);
    assert.equal(log?.url, 'https://project.test/rest/v1/assistant_turns');
    assert.equal(log.auth, 'Bearer sk');
    assert.equal(log.apikey, 'sk');
    assert.deepEqual(log.body, {
      user_id: USER,
      model: 'claude-haiku-5-5',
      question: 'מה זה?',
      answer: 'תשובה',
      input_tokens: 1000,
      cached_input_tokens: 2000,
      output_tokens: 500,
      cost_usd: 0.00037,
      tools: [],
    });
  });

  it('sends the help pack as a cached system block with the role line first', async () => {
    const w = world(ALLOWED);
    await handle(post({ question: 'מה זה?' }), ctx(w.fetcher));
    const [call] = modelCalls(w.calls);
    assert.equal(call?.body.model, 'claude-haiku-5-5');
    assert.equal(call.body.max_tokens, 1024);
    assert.deepEqual(call.body.system, [
      { type: 'text', text: `${HELP_PACK}\n\n${TOOL_RULES}`, cache_control: { type: 'ephemeral' } },
    ]);
    assert.deepEqual(call.body.messages, [
      { role: 'user', content: 'תפקיד המשתמש: מנהל מערכת (admin)\n\nמה זה?' },
    ]);
  });

  it('answers 502 without a log row when the model fails', async () => {
    const failures: World['model'][] = [
      () => Promise.resolve(Response.json({ error: { message: 'secret' } }, { status: 529 })),
      () => Promise.reject(new Error('stack trace here')),
      () => Promise.resolve(Response.json({ nope: true })),
    ];
    for (const model of failures) {
      const w = world(ALLOWED, model);
      const response = await handle(post({ question: 'q' }), ctx(w.fetcher));
      assert.equal(response.status, 502);
      const text = JSON.stringify(await response.json());
      assert.ok(!/secret|stack|anthropic-key/u.test(text));
      assert.equal(w.calls.filter((c) => c.url.endsWith('assistant_turns')).length, 0);
    }
  });

  it('answers 502 and no answer when the log insert fails', async () => {
    const w = world(ALLOWED, undefined, 500);
    const response = await handle(post({ question: 'q' }), ctx(w.fetcher));
    assert.equal(response.status, 502);
    assert.ok(!('answer' in ((await response.json()) as object)));
  });
});

describe('subject', () => {
  it('reads sub and returns null for a malformed token', () => {
    assert.equal(subject(TOKEN), USER);
    assert.equal(subject('garbage'), null);
    assert.equal(subject(`a.${segment({})}.c`), null);
  });
});

describe('assistant: roles', () => {
  const ask = (w: ReturnType<typeof world>) => handle(post({ question: 'שאלה' }), ctx(w.fetcher));
  const sent = (w: ReturnType<typeof world>) => JSON.stringify(modelCalls(w.calls)[0]?.body);

  it('sends the admin line, and all roles in one line', async () => {
    const w = world(ALLOWED);
    assert.equal((await ask(w)).status, 200);
    assert.ok(sent(w).includes('תפקיד המשתמש: מנהל מערכת (admin)\\n\\nשאלה'));
    const many = world(ALLOWED);
    many.roles.body = [{ role: 'admin' }, { role: 'editor' }, { role: 'unit_manager' }];
    await ask(many);
    const line = 'מנהל מערכת (admin), עורך (editor), מנהל יחידה (unit_manager)';
    assert.ok(sent(many).includes(`תפקיד המשתמש: ${line}`));
  });

  it('reads with the caller token and the public key, never the secret key', async () => {
    const w = world(ALLOWED);
    await ask(w);
    const read = w.calls.find((c) => c.url.includes('/role_grants?'));
    assert.equal(read?.auth, `Bearer ${TOKEN}`);
    assert.equal(read.apikey, 'pk');
    assert.ok(read.url.includes(`user_id=eq.${USER}`));
  });

  it('answers 502 with no model call and no log on a failed read', async () => {
    const bad = [
      { status: 500, body: null },
      { status: 200, body: { not: 'a list' } },
      { status: 200, body: [{ role: 5 }] },
      { status: 200, body: [] },
    ];
    for (const roles of bad) {
      const w = world(ALLOWED);
      w.roles = roles;
      assert.equal((await ask(w)).status, 502);
      assert.equal(modelCalls(w.calls).length, 0);
      assert.ok(!w.calls.some((c) => c.url.includes('assistant_turns')));
    }
  });

  it('refuses a non-admin before reading roles', async () => {
    const w = world(denied('role'));
    assert.equal((await ask(w)).status, 403);
    assert.ok(!w.calls.some((c) => c.url.includes('role_grants')));
    assert.equal(modelCalls(w.calls).length, 0);
  });
});
