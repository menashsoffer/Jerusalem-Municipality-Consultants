import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { GUIDE_SOURCE, planGuide, shapeProcess } from '../_shared/assistant/guide.ts';
import { runTool, type ToolContext } from '../_shared/assistant/tools.ts';

// The procurement guide tools of the assistant (issue #496).

function setup(body: unknown, status = 200) {
  const calls: { url: string; body: string; auth: string }[] = [];
  const fetcher: typeof fetch = (url, init) => {
    const headers = init?.headers as Record<string, string>;
    calls.push({
      url: typeof url === 'string' ? url : '',
      body: typeof init?.body === 'string' ? init.body : '',
      auth: headers.Authorization ?? '',
    });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  const env = { url: 'https://p.test', publicKey: 'pk', secretKey: 'sk' };
  const ctx: ToolContext = { env, token: 'caller-token', fetcher };
  return { ctx, calls };
}

const PROCESS = {
  id: 7,
  title: 'תשלום',
  subtitle: null,
  parties: [{ id: 1, name: 'החשבות', color: '#F4B183' }],
  steps: [
    {
      id: 20,
      row: 9,
      col: 4,
      kind: 'end',
      body: 'סיימת',
      party_id: null,
      popup: null,
      has_amount: false,
      verification: 'extracted',
    },
    {
      id: 10,
      row: 1,
      col: 4,
      kind: 'step',
      body: 'מנהל חשבונות מפיק שובר',
      party_id: 1,
      popup: 'אם יש יתרה שלילית',
      has_amount: true,
      verification: 'unverified',
    },
  ],
  transitions: [
    { from: 10, to: 20, verification: 'unverified' },
    { from: 10, to: null, verification: 'unverified' },
  ],
  links: [
    { step_id: 10, kind: 'document', url: 'https://sp.test/a', process_id: null },
    { step_id: 20, kind: 'process', url: null, process_id: 3 },
  ],
};

describe('guide tools', () => {
  it('search the guide as the caller and point to each process page', async () => {
    const found = [{ id: 7, title: 'תשלום', steps: [{ id: 10, body: 'שובר תשלום' }] }];
    const { ctx, calls } = setup(found);
    const out = await runTool('guide_search', { query: '  שובר תשלום ' }, ctx);
    assert.equal(out.isError, false);
    assert.deepEqual(calls, [
      {
        url: 'https://p.test/functions/v1/api/guide/search',
        body: JSON.stringify({ query: 'שובר תשלום' }),
        auth: 'Bearer caller-token',
      },
    ]);
    assert.deepEqual(JSON.parse(out.content), {
      processes: [
        { process_id: 7, title: 'תשלום', page: '#/guide/process/7', steps: ['שובר תשלום'] },
      ],
    });
  });

  it('read a process as numbered steps with who is responsible and what is unverified', () => {
    const shaped = shapeProcess(PROCESS);
    assert.equal(shaped.page, '#/guide/process/7');
    assert.equal(shaped.source, GUIDE_SOURCE);
    assert.deepEqual(shaped.steps[0], {
      n: 1,
      kind: 'step',
      text: 'מנהל חשבונות מפיק שובר',
      responsible: 'החשבות',
      explanation: 'אם יש יתרה שלילית',
      links: ['document: https://sp.test/a'],
      next: [2],
      unverified: ['השלב לא אומת', 'הסכום מ-2023 ולא אומת', 'חיבור לשלב הבא לא אומת'],
    });
    const end = shaped.steps.at(1);
    assert.ok(end);
    assert.deepEqual(end.links, ['תהליך המשך: process_id 3']);
    assert.equal(end.responsible, null);
    assert.deepEqual(end.unverified, []);
  });

  it('call the process route with the id', async () => {
    const { ctx, calls } = setup(PROCESS);
    const out = await runTool('guide_process', { process_id: 7 }, ctx);
    assert.equal(out.isError, false);
    assert.equal(calls[0]?.body, JSON.stringify({ id: 7 }));
    assert.match(out.content, /החשבות/u);
  });

  it('refuse bad input before any call', async () => {
    for (const [name, input] of [
      ['guide_search', { query: 'x' }],
      ['guide_search', { query: 3 }],
      ['guide_process', { process_id: '7' }],
      ['guide_process', { process_id: 0 }],
      ['guide_process', { process_id: 1.5 }],
    ] as const) {
      const { ctx, calls } = setup({});
      const out = await runTool(name, input, ctx);
      assert.equal(out.isError, true, `${name} ${JSON.stringify(input)}`);
      assert.equal(calls.length, 0);
    }
    assert.equal(planGuide('other', { query: 'תשלום' }), null);
  });

  it('cut a long query to 200 characters', () => {
    const plan = planGuide('guide_search', { query: 'א'.repeat(300) });
    assert.deepEqual(plan?.body, { query: 'א'.repeat(200) });
  });
});
