import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { HELP_PACK } from '../_shared/assistant/help-pack.ts';
import { currentThreshold } from '../_shared/assistant/thresholds.ts';
import { runTool, TOOLS, type ToolContext } from '../_shared/assistant/tools.ts';

const row = (from: string, until: string | null, max: number) => ({
  valid_from: from,
  valid_until: until,
  no_tender_max: max,
  zuta4_max: max + 1,
  zuta6_max: max + 2,
  is_official: false,
});
const ROWS = [
  row('2027-01-16', '2027-02-15', 300),
  row('2026-12-16', '2027-01-15', 200),
  row('2026-11-16', '2026-12-15', 100),
];

function setup(status: number, body: unknown): { ctx: ToolContext; urls: string[] } {
  const urls: string[] = [];
  const fetcher: typeof fetch = (url) => {
    urls.push(typeof url === 'string' ? url : '');
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  const env = { url: 'https://p.test', publicKey: 'pk', secretKey: 'sk' };
  return { ctx: { env, token: 'caller-token', fetcher }, urls };
}

describe('current_threshold', () => {
  it('returns the row in force today with the route of each amount', () => {
    const page = '#/thresholds';
    assert.deepEqual(currentThreshold(ROWS, '2026-12-27'), {
      valid_from: '2026-12-16',
      valid_until: '2027-01-15',
      is_official: false,
      routes: [
        { route: 'ללא מכרז', up_to: 200 },
        { route: 'מכרז זוטא, 4 פניות', up_to: 201 },
        { route: 'מכרז זוטא, 6 פניות', up_to: 202 },
        { route: 'מכרז פומבי', above: 202 },
      ],
      page,
    });
  });

  it('counts both the first and the last day as in force', () => {
    const from = (today: string) => {
      const found = currentThreshold(ROWS, today);
      return 'valid_from' in found ? found.valid_from : null;
    };
    assert.equal(from('2026-12-15'), '2026-11-16');
    assert.equal(from('2026-12-16'), '2026-12-16');
    assert.equal(from('2027-01-15'), '2026-12-16');
  });

  it('never falls back to an expired row', () => {
    assert.deepEqual(currentThreshold([ROWS[2]], '2026-12-27'), {
      missing: 'אין סף מאושר שמכסה את היום',
      page: '#/thresholds',
    });
    assert.ok('missing' in currentThreshold(null, '2026-12-27'));
  });

  it('reads the table as the caller', async () => {
    const { ctx, urls } = setup(200, [row('2000-01-01', null, 5)]);
    const out = await runTool('current_threshold', {}, ctx);
    assert.equal(out.isError, false);
    assert.match(out.content, /"up_to":5/u);
    assert.equal(urls.length, 1);
    assert.match(urls[0] ?? '', /^https:\/\/p\.test\/rest\/v1\/thresholds\?select=/u);
  });

  it('reports a refused read as an error', async () => {
    assert.equal((await runTool('current_threshold', {}, setup(403, {}).ctx)).isError, true);
  });

  it('keeps the amounts out of the help pack, which names the tool instead', () => {
    const section = HELP_PACK.split('## הסף הנוכחי')[1]?.split('\n## ')[0] ?? '';
    assert.match(section, /current_threshold/u);
    assert.doesNotMatch(section, /\d{3},\d{3}/u);
  });
});

describe('search_suppliers description', () => {
  it('says the search covers category and registry', () => {
    const tool = TOOLS.find((t) => t.name === 'search_suppliers');
    assert.match(tool?.description ?? '', /category.*registry/u);
  });
});
