import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { sendQuestion } from '../client.ts';
import type { ClientOptions } from '../client.ts';
import { costOf } from '../cost.ts';
import { jsonResponse, mockFetch, okBody, sent } from './client-fixtures.ts';

const options: ClientOptions = {
  apiKey: 'key-from-param',
  model: 'claude-haiku-5-5',
  system: 'חבילת עזרה',
  question: 'מה הסף?',
};

describe('sendQuestion request', () => {
  it('posts the documented request shape', async () => {
    const { fetchImpl, calls } = mockFetch(() => jsonResponse(okBody('תשובה')));
    await sendQuestion(options, fetchImpl);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, 'https://api.anthropic.com/v1/messages');
    const req = sent(calls);
    assert.equal(req.method, 'POST');
    assert.deepEqual(req.headers, {
      'x-api-key': 'key-from-param',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    });
    const body = req.body;
    assert.equal(body.model, 'claude-haiku-5-5');
    assert.equal(body.max_tokens, 1024);
    assert.deepEqual(body.system, [
      { type: 'text', text: 'חבילת עזרה', cache_control: { type: 'ephemeral' } },
    ]);
    assert.deepEqual(body.messages, [{ role: 'user', content: 'מה הסף?' }]);
  });

  it('honors maxTokens', async () => {
    const { fetchImpl, calls } = mockFetch(() => jsonResponse(okBody('x')));
    await sendQuestion({ ...options, maxTokens: 7 }, fetchImpl);
    assert.equal(sent(calls).body.max_tokens, 7);
  });

  it('uses the key parameter, not the environment', async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'env-key';
    try {
      const { fetchImpl, calls } = mockFetch(() => jsonResponse(okBody('x')));
      await sendQuestion(options, fetchImpl);
      assert.equal(sent(calls).headers['x-api-key'], 'key-from-param');
    } finally {
      if (previous === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = previous;
    }
  });

  it('client source never mentions process.env', () => {
    const source = readFileSync(new URL('../client.ts', import.meta.url), 'utf8');
    assert.ok(!source.includes('process.env'));
  });
});

describe('sendQuestion result', () => {
  it('maps text and usage, compatible with costOf', async () => {
    const body = {
      content: [{ type: 'text', text: 'א' }, { type: 'tool_use' }, { type: 'text', text: 'ב' }],
      usage: { input_tokens: 1000, cache_read_input_tokens: 2000, output_tokens: 300 },
    };
    const { fetchImpl } = mockFetch(() => jsonResponse(body));
    const result = await sendQuestion(options, fetchImpl);
    assert.ok(result.ok);
    assert.equal(result.answer, 'אב');
    assert.deepEqual(result.usage, { input: 1000, cachedInput: 2000, output: 300 });
    assert.ok(costOf(options.model, result.usage) > 0);
  });

  it('defaults a missing cache field to 0', async () => {
    const body = { content: [], usage: { input_tokens: 4, output_tokens: 2 } };
    const { fetchImpl } = mockFetch(() => jsonResponse(body));
    const result = await sendQuestion(options, fetchImpl);
    assert.ok(result.ok);
    assert.equal(result.usage.cachedInput, 0);
  });
});

describe('sendQuestion errors', () => {
  for (const status of [429, 500]) {
    it(`returns an http error for ${String(status)}`, async () => {
      const { fetchImpl } = mockFetch(() => jsonResponse({ error: 'x' }, status));
      const result = await sendQuestion(options, fetchImpl);
      assert.deepEqual(result, { ok: false, error: { kind: 'http', status } });
    });
  }

  it('keeps the API error message of an http error', async () => {
    const body = { type: 'error', error: { type: 'invalid_request_error', message: 'low credit' } };
    const { fetchImpl } = mockFetch(() => jsonResponse(body, 400));
    const result = await sendQuestion(options, fetchImpl);
    assert.deepEqual(result, {
      ok: false,
      error: { kind: 'http', status: 400, message: 'invalid_request_error: low credit' },
    });
  });

  it('returns a network error when fetch rejects', async () => {
    const { fetchImpl } = mockFetch(() => Promise.reject(new Error('offline')));
    const result = await sendQuestion(options, fetchImpl);
    assert.ok(!result.ok);
    assert.equal(result.error.kind, 'network');
  });

  it('returns bad_response for a wrong shape', async () => {
    const { fetchImpl } = mockFetch(() => jsonResponse({ hello: 1 }));
    const result = await sendQuestion(options, fetchImpl);
    assert.ok(!result.ok);
    assert.equal(result.error.kind, 'bad_response');
  });

  it('returns bad_response for a non-JSON body', async () => {
    const { fetchImpl } = mockFetch(() => new Response('not json', { status: 200 }));
    const result = await sendQuestion(options, fetchImpl);
    assert.ok(!result.ok);
    assert.equal(result.error.kind, 'bad_response');
  });
});
