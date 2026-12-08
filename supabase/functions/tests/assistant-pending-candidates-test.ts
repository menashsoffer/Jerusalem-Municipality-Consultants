import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { runTool, type ToolContext } from '../_shared/assistant/tools.ts';

const ID = '123e4567-e89b-42d3-a456-426614174000';
const NAME = 'pending_identifier_candidates';
const BASE =
  'https://p.test/rest/v1/identifier_candidates' +
  '?select=id,supplier_id,scheme,value,supplier:suppliers(display_name)&status=eq.pending&order=found_at.desc&limit=20';

interface Call {
  url: string;
  method: string;
  auth: string;
}

function setup(status: number, body: unknown): { ctx: ToolContext; calls: Call[] } {
  const calls: Call[] = [];
  const fetcher: typeof fetch = (url, init) => {
    const headers = init?.headers as Record<string, string>;
    calls.push({
      url: typeof url === 'string' ? url : '',
      method: init?.method ?? '',
      auth: headers.Authorization ?? '',
    });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  const env = { url: 'https://p.test', publicKey: 'pk', secretKey: 'sk' };
  return { ctx: { env, token: 'caller-token', fetcher }, calls };
}

describe('pending_identifier_candidates', () => {
  it('sends one GET as the caller and shapes the rows', async () => {
    const supplier = { display_name: 'אדריכלים בע"מ' };
    const row = {
      id: 'c1',
      supplier_id: ID,
      supplier,
      scheme: 'company',
      value: '512345678',
      x: 1,
    };
    const { ctx, calls } = setup(200, [row, { id: 'bad' }]);
    const out = await runTool(NAME, {}, ctx);
    assert.equal(out.isError, false);
    assert.deepEqual(calls, [{ url: BASE, method: 'GET', auth: 'Bearer caller-token' }]);
    const shaped = [
      {
        candidate_id: 'c1',
        supplier_id: ID,
        supplier_name: 'אדריכלים בע"מ',
        scheme: 'company',
        value: '512345678',
      },
    ];
    assert.deepEqual(JSON.parse(out.content), shaped);
  });

  it('keeps a row whose supplier the caller cannot read, with no name', async () => {
    const row = { id: 'c2', supplier_id: ID, supplier: null, scheme: 'company', value: '1' };
    const out = await runTool(NAME, {}, setup(200, [row]).ctx);
    const parsed = JSON.parse(out.content) as { supplier_name: unknown }[];
    assert.equal(parsed[0]?.supplier_name, null);
  });

  it('filters by a valid supplier_id', async () => {
    const { ctx, calls } = setup(200, []);
    await runTool(NAME, { supplier_id: ID }, ctx);
    assert.deepEqual(
      calls.map((c) => c.url),
      [`${BASE}&supplier_id=eq.${ID}`],
    );
  });

  it('rejects a bad supplier_id without a request', async () => {
    const { ctx, calls } = setup(200, []);
    for (const bad of ['nope', 5, '']) {
      assert.equal((await runTool(NAME, { supplier_id: bad }, ctx)).isError, true);
    }
    assert.equal(calls.length, 0);
  });

  it('maps 401, 403 and 42501 to the no-data error without the body', async () => {
    const refusals: [number, unknown][] = [
      [401, { secret: 'leak' }],
      [403, { secret: 'leak' }],
      [400, { code: '42501', secret: 'leak' }],
    ];
    for (const [status, body] of refusals) {
      const out = await runTool(NAME, {}, setup(status, body).ctx);
      assert.equal(out.isError, true);
      assert.equal(out.content, 'הנתונים אינם זמינים למשתמש הזה');
    }
  });

  it('maps another failure to the failed-read error', async () => {
    const out = await runTool(NAME, {}, setup(500, { secret: 'leak' }).ctx);
    assert.equal(out.isError, true);
    assert.equal(out.content, 'קריאת הנתונים נכשלה');
  });
});
