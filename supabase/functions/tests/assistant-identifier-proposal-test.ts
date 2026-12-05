import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { runLoop } from '../_shared/assistant/loop.ts';
import { HELP_PACK } from '../_shared/assistant/help-pack.ts';

const ENV = { url: 'https://project.test', publicKey: 'pk', secretKey: 'sk' };
const USAGE = { input_tokens: 10, cache_read_input_tokens: 0, output_tokens: 5 };
const ID = '123e4567-e89b-42d3-a456-426614174000';

const use = (input: unknown) => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id: 't1', name: 'propose_identifier_decision', input }],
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

describe('propose_identifier_decision', () => {
  it('returns a proposal for approve and for reject, calling only the model', async () => {
    const cases = [
      ['approve', true],
      ['reject', false],
    ] as const;
    for (const [decision, accept] of cases) {
      const w = setup([use({ candidate_id: ID, decision }), text]);
      const result = await w.run();
      assert.ok(result.ok);
      assert.deepEqual(w.others, []);
      assert.partialDeepStrictEqual(result.proposals, [
        { action: 'identifier_decision', params: { candidate: ID, accept } },
      ]);
    }
  });

  it('gives is_error and no proposal for bad input', async () => {
    const bad = [
      { candidate_id: 'x', decision: 'approve' },
      { candidate_id: ID, decision: 'maybe' },
      { candidate_id: ID },
      { decision: 'approve' },
      { candidate_id: ID, decision: 'approve', extra: 1 },
      null,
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

  it('is described in the help pack with the caution', () => {
    assert.match(HELP_PACK, /propose_identifier_decision/u);
    assert.match(HELP_PACK, /רק מועמדים עד שהם מאושרים/u);
    assert.match(HELP_PACK, /אינו הוכחה שמדובר באותו ספק/u);
  });
});
