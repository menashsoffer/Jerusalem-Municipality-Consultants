import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { costOf } from '../_shared/assistant/cost.ts';
import { ROLE_LINE } from '../_shared/assistant/messages.ts';
import { askModel } from '../_shared/assistant/model.ts';

const OPTIONS = {
  apiKey: 'key-1',
  system: 'PACK',
  messages: [{ role: 'user' as const, content: `${ROLE_LINE}\n\nשאלה?` }],
  tools: [],
};

function reply(body: unknown, status = 200): typeof fetch {
  return () => Promise.resolve(Response.json(body, { status }));
}

describe('costOf', () => {
  it('prices a million of each kind at 0.61 USD', () => {
    assert.equal(costOf({ input: 1e6, cachedInput: 1e6, output: 1e6 }), 0.61);
  });

  it('rounds to 6 decimals', () => {
    assert.equal(costOf({ input: 1234567, cachedInput: 0, output: 0 }), 0.123457);
    assert.equal(costOf({ input: 3, cachedInput: 0, output: 0 }), 0);
  });
});

describe('askModel', () => {
  it('sends a cached system block and the role line before the question', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetcher: typeof fetch = (url, init) => {
      seen = { url: url instanceof Request ? url.url : url.toString(), init: init ?? {} };
      return Promise.resolve(Response.json({ content: [{ type: 'text', text: 'a' }], usage: {} }));
    };
    await askModel(OPTIONS, fetcher);
    assert.ok(seen);
    const { url, init } = seen as { url: string; init: RequestInit };
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(new Headers(init.headers).get('x-api-key'), 'key-1');
    assert.deepEqual(JSON.parse(init.body as string), {
      model: 'claude-haiku-5-5',
      max_tokens: 1024,
      system: [{ type: 'text', text: 'PACK', cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `${ROLE_LINE}\n\nשאלה?` }],
      tools: [],
    });
  });

  it('returns the text and usage, counting cache creation as input', async () => {
    const result = await askModel(
      OPTIONS,
      reply({
        content: [
          { type: 'text', text: 'שלום ' },
          { type: 'tool_use' },
          { type: 'text', text: 'עולם' },
        ],
        usage: {
          input_tokens: 10,
          cache_creation_input_tokens: 5,
          cache_read_input_tokens: 7,
          output_tokens: 3,
        },
      }),
    );
    assert.ok(result.ok);
    assert.equal(result.answer, 'שלום עולם');
    assert.deepEqual(result.usage, { input: 15, cachedInput: 7, output: 3 });
    assert.deepEqual(result.toolUses, []);
  });

  it('parses tool_use blocks and the stop reason', async () => {
    const result = await askModel(
      OPTIONS,
      reply({
        content: [{ type: 'tool_use', id: 't1', name: 'home_overview', input: {} }],
        stop_reason: 'tool_use',
        usage: {},
      }),
    );
    assert.ok(result.ok);
    assert.equal(result.stopReason, 'tool_use');
    assert.deepEqual(result.toolUses, [{ id: 't1', name: 'home_overview', input: {} }]);
  });

  it('treats bad numbers in usage as zero', async () => {
    const result = await askModel(
      OPTIONS,
      reply({ content: [{ type: 'text', text: 'a' }], usage: { input_tokens: -4 } }),
    );
    assert.deepEqual(result.ok && result.usage, { input: 0, cachedInput: 0, output: 0 });
  });

  it('fails on http errors, network errors and unexpected bodies', async () => {
    const bodies = [{ error: { message: 'secret detail' } }, 'x', { content: [], usage: {} }];
    assert.deepEqual(await askModel(OPTIONS, reply(bodies[0], 500)), { ok: false });
    assert.deepEqual(await askModel(OPTIONS, reply(bodies[1])), { ok: false });
    assert.deepEqual(await askModel(OPTIONS, reply(bodies[2])), { ok: false });
    assert.deepEqual(await askModel(OPTIONS, () => Promise.reject(new Error('down'))), {
      ok: false,
    });
  });
});
