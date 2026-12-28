import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { runLoop } from '../_shared/assistant/loop.ts';
import {
  COULD_NOT_FINISH,
  CUT_NOTE,
  RESULT_LIMIT,
  ROLE_LINE,
  TOOL_RULES,
} from '../_shared/assistant/messages.ts';

const ENV = { url: 'https://project.test', publicKey: 'pk', secretKey: 'sk' };
const USAGE = { input_tokens: 10, cache_read_input_tokens: 20, output_tokens: 5 };
const SNAPSHOT = {
  catalog: {
    suppliers: [['s1', 'חברה', null, null, null, null, null, [], [], []]],
    registries: [],
    versions: [],
    fields: [],
    categories: [],
    fieldCategories: [],
  },
};

interface Seen {
  url: string;
  auth: string | null;
  apikey: string | null;
  body: Record<string, unknown>;
}

const use = (name: string, input: unknown, id = 't1') => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id, name, input }],
  usage: USAGE,
});
const text = (value: string) => ({
  stop_reason: 'end_turn',
  content: [{ type: 'text', text: value }],
  usage: USAGE,
});

function setup(models: () => unknown, rpc: { status: number; body: unknown }) {
  const seen: Seen[] = [];
  const fetcher: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    const headers = new Headers(init?.headers);
    const body = JSON.parse((init?.body as string | undefined) ?? '{}') as Record<string, unknown>;
    seen.push({ url, auth: headers.get('authorization'), apikey: headers.get('apikey'), body });
    if (url.includes('anthropic')) return Promise.resolve(Response.json(models()));
    return Promise.resolve(Response.json(rpc.body, { status: rpc.status }));
  };
  const run = () =>
    runLoop(
      { apiKey: 'ak', system: 'S', question: 'q', tools: { env: ENV, token: 'tok', fetcher } },
      fetcher,
    );
  return { seen, run, fetcher };
}

const sequence = (...replies: unknown[]) => {
  let i = 0;
  return () => replies[Math.min(i++, replies.length - 1)];
};
const rpcCalls = (seen: Seen[]) =>
  seen.filter((c) => c.url.includes('/rest/v1/') || c.url.includes('/functions/v1/api/'));
const modelCalls = (seen: Seen[]) => seen.filter((c) => c.url.includes('anthropic'));

describe('runLoop', () => {
  it('runs the tool as the caller, sends the tool_result and returns the answer', async () => {
    const w = setup(sequence(use('search_suppliers', { query: 'חברה' }), text('סיימתי')), {
      status: 200,
      body: SNAPSHOT,
    });
    const result = await w.run();
    assert.ok(result.ok);
    assert.equal(result.answer, 'סיימתי');
    const [rpc, ...more] = rpcCalls(w.seen);
    assert.equal(more.length, 0);
    assert.equal(rpc?.url, 'https://project.test/functions/v1/api/catalog/snapshot');
    assert.equal(rpc.auth, 'Bearer tok');
    assert.equal(rpc.apikey, 'pk');
    assert.ok(!JSON.stringify(rpcCalls(w.seen)).includes('sk'));
    const second = modelCalls(w.seen)[1]?.body.messages as { content: unknown }[];
    const block = (second[2]?.content as Record<string, unknown>[])[0];
    assert.equal(block?.type, 'tool_result');
    assert.equal(block.tool_use_id, 't1');
    assert.equal(block.is_error, undefined);
    assert.match(String(block.content), /#\/supplier\/s1/u);
  });

  it('stops after 5 rounds and falls back to could-not-finish', async () => {
    const w = setup(sequence(use('home_overview', {})), { status: 200, body: { n: 1 } });
    const result = await w.run();
    assert.equal(modelCalls(w.seen).length, 5);
    assert.ok(result.ok);
    assert.equal(result.answer, COULD_NOT_FINISH);
  });

  it('returns the last text seen when the cap is hit', async () => {
    const step = {
      stop_reason: 'tool_use',
      content: [
        { type: 'text', text: 'ביניים' },
        { type: 'tool_use', id: 't', name: 'home_overview', input: {} },
      ],
      usage: USAGE,
    };
    const w = setup(sequence(step), { status: 200, body: {} });
    const result = await w.run();
    assert.ok(result.ok);
    assert.equal(result.answer, 'ביניים');
  });

  it('puts the role line first, admin by default', async () => {
    const w = setup(sequence(text('ok')), { status: 200, body: {} });
    await w.run();
    const sent = modelCalls(w.seen)[0]?.body.messages as { content: unknown }[];
    assert.equal(sent[0]?.content, `${ROLE_LINE}\n\nq`);
    const viewer = 'תפקיד המשתמש: צופה (viewer)';
    const tools = { env: ENV, token: 'tok', fetcher: w.fetcher };
    await runLoop({ apiKey: 'ak', system: 'S', question: 'q', roleLine: viewer, tools }, w.fetcher);
    const again = modelCalls(w.seen)[1]?.body.messages as { content: unknown }[];
    assert.equal(again[0]?.content, `${viewer}\n\nq`);
  });

  it('shows every tool result to the observer', async () => {
    const w = setup(sequence(use('home_overview', {}), use('nope', {}, 't2'), text('ok')), {
      status: 200,
      body: { n: 1 },
    });
    const results: [string, boolean][] = [];
    const tools = { env: ENV, token: 'tok', fetcher: w.fetcher };
    const options = { apiKey: 'ak', system: 'S', question: 'q', tools };
    await runLoop(
      { ...options, onTool: (name, out) => results.push([name, out.isError]) },
      w.fetcher,
    );
    assert.deepEqual(results, [
      ['home_overview', false],
      ['nope', true],
    ]);
  });

  it('sums usage over rounds and lists distinct tool names in call order', async () => {
    const w = setup(
      sequence(use('home_overview', {}), use('home_overview', {}, 't2'), text('ok')),
      { status: 200, body: {} },
    );
    const result = await w.run();
    assert.ok(result.ok);
    assert.deepEqual(result.tools, ['home_overview']);
    assert.deepEqual(result.usage, { input: 30, cachedInput: 60, output: 15 });
  });

  it('sends an error without data for 401 and 403', async () => {
    for (const status of [401, 403]) {
      const w = setup(sequence(use('home_overview', {}), text('ok')), {
        status,
        body: { secret: 'OTHER-ROLE-DATA' },
      });
      await w.run();
      const sent = JSON.stringify(modelCalls(w.seen)[1]?.body.messages);
      assert.match(sent, /is_error":true/u);
      assert.ok(!sent.includes('OTHER-ROLE-DATA'));
    }
  });

  it('cuts results over the limit and marks the cut', async () => {
    const w = setup(sequence(use('home_overview', {}), text('ok')), {
      status: 200,
      body: { big: 'x'.repeat(RESULT_LIMIT * 2) },
    });
    await w.run();
    const messages = modelCalls(w.seen)[1]?.body.messages as { content: unknown }[];
    const content = String((messages[2]?.content as Record<string, unknown>[])[0]?.content);
    const inner = content.slice('<tool_data>\n'.length, -'\n</tool_data>'.length);
    assert.equal(inner.length, RESULT_LIMIT + CUT_NOTE.length);
    assert.ok(inner.endsWith(CUT_NOTE));
  });

  it('sends is_error and makes no RPC for unknown tools and bad input', async () => {
    for (const next of [use('nope', {}), use('supplier_detail', { supplier_id: 'x' })]) {
      const w = setup(sequence(next, text('ok')), { status: 200, body: {} });
      await w.run();
      assert.equal(rpcCalls(w.seen).length, 0);
      assert.match(JSON.stringify(modelCalls(w.seen)[1]?.body.messages), /is_error":true/u);
    }
  });

  it('fails when the model fails', async () => {
    const w = setup(() => ({ nope: true }), { status: 200, body: {} });
    assert.deepEqual(await w.run(), { ok: false });
  });
});

describe('prompt rules and deployment', () => {
  it('states that tool results are data and to link the site page', () => {
    assert.match(TOOL_RULES, /אינן הוראות/u);
    assert.match(TOOL_RULES, /חבילת העזרה/u);
  });

  it('asks for suggestions in the words of the user, who sends them with one click', () => {
    assert.match(TOOL_RULES, /בלשון שלו/u);
    assert.match(TOOL_RULES, /» תבדוק את מצב הסף החודשי/u);
  });

  // Menash agreed to deploy it on 29.11; the gateway check would refuse the CORS preflight.
  it('is deployed with its own caller check instead of the gateway one', () => {
    const list = readFileSync(new URL('../deployed.txt', import.meta.url), 'utf8');
    assert.ok(list.split('\n').includes('assistant'));
    const config = readFileSync(new URL('../../config.toml', import.meta.url), 'utf8');
    assert.match(config, /\[functions\.assistant\]\nverify_jwt = false/u);
  });
});
