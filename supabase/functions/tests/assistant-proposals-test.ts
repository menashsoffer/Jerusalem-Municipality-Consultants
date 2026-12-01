import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { runLoop } from '../_shared/assistant/loop.ts';
import { MAX_PROPOSALS, statusProposal } from '../_shared/assistant/proposals.ts';
import { runTool } from '../_shared/assistant/tools.ts';

const ID = '123e4567-e89b-42d3-a456-426614174000';
const ENV = { url: 'https://project.test', publicKey: 'pk', secretKey: 'sk' };
const USAGE = { input_tokens: 10, cache_read_input_tokens: 0, output_tokens: 5 };
const VALID = { supplier_id: ID, status: 'inactive', reason: 'החברה פורקה' };

const use = (input: unknown, id = 't1') => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id, name: 'propose_supplier_status', input }],
  usage: USAGE,
});
const text = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'הכנתי' }], usage: USAGE };

/** A fetcher that answers the model in turn and records every other call. */
function setup(replies: unknown[]) {
  const writes: string[] = [];
  let i = 0;
  const fetcher: typeof fetch = (input) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes('anthropic')) return Promise.resolve(Response.json(replies[i++] ?? text));
    writes.push(url);
    return Promise.resolve(Response.json({}));
  };
  const run = () =>
    runLoop(
      { apiKey: 'ak', system: 'S', question: 'q', tools: { env: ENV, token: 'tok', fetcher } },
      fetcher,
    );
  return { writes, run };
}

describe('propose_supplier_status', () => {
  it('returns the proposal and calls nothing but the model', async () => {
    const w = setup([use(VALID), text]);
    const result = await w.run();
    assert.ok(result.ok);
    assert.deepEqual(w.writes, []);
    assert.deepEqual(result.proposals, [
      {
        action: 'supplier_status',
        params: { supplier: ID, active: false, reason: 'החברה פורקה' },
        summary: 'סימון הספק כלא פעיל. סיבה: החברה פורקה',
      },
    ]);
  });

  it('refuses bad input with is_error and no proposal', async () => {
    const bad = [
      { ...VALID, supplier_id: 'x' },
      { ...VALID, status: 'deleted' },
      { ...VALID, reason: ' ' },
      { ...VALID, reason: 'א'.repeat(501) },
      'x',
    ];
    for (const input of bad) {
      const out = await runTool('propose_supplier_status', input, {
        env: ENV,
        token: 'tok',
        fetcher: () => Promise.reject(new Error('no call expected')),
      });
      assert.equal(out.isError, true);
    }
    const w = setup([use(bad[0]), text]);
    const result = await w.run();
    assert.ok(result.ok);
    assert.deepEqual(result.proposals, []);
    assert.deepEqual(w.writes, []);
  });

  it('keeps at most MAX_PROPOSALS per answer', async () => {
    const many = Array.from({ length: MAX_PROPOSALS + 2 }, (_, n) => use(VALID, `t${String(n)}`));
    const result = await setup([...many, text]).run();
    assert.ok(result.ok);
    assert.equal(result.proposals.length, MAX_PROPOSALS);
  });

  it('builds a return-to-active summary and trims the reason', () => {
    const proposal = statusProposal({ ...VALID, status: 'active', reason: '  חזר לפעול  ' });
    assert.ok(proposal);
    assert.equal(proposal.summary, 'החזרת הספק לפעיל. סיבה: חזר לפעול');
    assert.equal(proposal.params.active, true);
  });
});
