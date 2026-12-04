import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { runLoop } from '../_shared/assistant/loop.ts';
import { HELP_PACK } from '../_shared/assistant/help-pack.ts';
import { MAX_PROPOSALS } from '../_shared/assistant/proposals.ts';
import { readEngagement } from '../_shared/assistant/proposals-engagement.ts';
import { createSchema } from '../api/domains/engagements/schemas.ts';

const ENV = { url: 'https://project.test', publicKey: 'pk', secretKey: 'sk' };
const USAGE = { input_tokens: 10, cache_read_input_tokens: 0, output_tokens: 5 };
const VALID = {
  unitId: '123e4567-e89b-42d3-a456-426614174000',
  subject: 'ייעוץ משפטי',
  estimatedValue: 120000,
  valueIncludesVat: true,
  requestedExemption: null,
};

const use = (input: unknown, id = 't1', name = 'propose_engagement_request') => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id, name, input }],
  usage: USAGE,
});
const text = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'הכנתי' }], usage: USAGE };

function setup(replies: unknown[]) {
  const others: string[] = [];
  const toolResults: string[] = [];
  let i = 0;
  const fetcher: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes('anthropic')) {
      toolResults.push(typeof init?.body === 'string' ? init.body : '');
      return Promise.resolve(Response.json(replies[i++] ?? text));
    }
    others.push(url);
    return Promise.resolve(Response.json({}));
  };
  const run = () =>
    runLoop(
      { apiKey: 'ak', system: 'S', question: 'q', tools: { env: ENV, token: 'tok', fetcher } },
      fetcher,
    );
  return { others, toolResults, run };
}

describe('propose_engagement_request', () => {
  it('returns a proposal and calls nothing but the model', async () => {
    const w = setup([use(VALID), text]);
    const result = await w.run();
    assert.ok(result.ok);
    assert.deepEqual(w.others, []);
    assert.equal(result.proposals.length, 1);
    assert.partialDeepStrictEqual(result.proposals, [
      { action: 'engagement_request', params: VALID },
    ]);
  });

  it('gives is_error and no proposal for input the schema refuses', async () => {
    const bad = [
      { ...VALID, unitId: 'x' },
      { ...VALID, extra: 1 },
      { ...VALID, subject: 'א'.repeat(1001) },
      { ...VALID, estimatedValue: '5' },
    ];
    for (const input of bad) {
      const w = setup([use(input), text]);
      const result = await w.run();
      assert.ok(result.ok);
      assert.deepEqual(result.proposals, []);
      assert.deepEqual(w.others, []);
      assert.match(w.toolResults.join('\n'), /"is_error":true/u);
    }
  });

  it('shares the proposal cap with the status proposals', async () => {
    const many = Array.from({ length: MAX_PROPOSALS + 2 }, (_, n) => use(VALID, `t${String(n)}`));
    const result = await setup([...many, text]).run();
    assert.ok(result.ok);
    assert.equal(result.proposals.length, MAX_PROPOSALS);
  });

  it('accepts exactly what the api create schema accepts', () => {
    const cases: unknown[] = [
      VALID,
      { ...VALID, requestedExemption: 'א'.repeat(20) },
      { ...VALID, requestedExemption: 'א'.repeat(21) },
      { ...VALID, unitId: 'x' },
      { ...VALID, extra: 1 },
      { ...VALID, subject: 'א'.repeat(1000) },
      { ...VALID, subject: 'א'.repeat(1001) },
      { ...VALID, estimatedValue: '5' },
      { ...VALID, estimatedValue: 1e12 + 1 },
      { ...VALID, estimatedValue: Number.NaN },
      { ...VALID, valueIncludesVat: 'yes' },
      { unitId: VALID.unitId, subject: 'x' },
      null,
      [],
    ];
    for (const input of cases) {
      assert.equal(readEngagement(input) !== null, createSchema.safeParse(input).success);
    }
  });

  it('is described in the help pack', () => {
    assert.match(HELP_PACK, /propose_engagement_request/u);
    assert.match(HELP_PACK, /בודקים בכרטיס לפני האישור/u);
  });
});
