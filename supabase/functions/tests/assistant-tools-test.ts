import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { normalize } from '../_shared/assistant/normalize.ts';
import { numberQuery, searchSuppliers } from '../_shared/assistant/supplier-search.ts';
import { runTool, TOOLS, type ToolContext } from '../_shared/assistant/tools.ts';

const ID = '20000000-0000-0000-0000-000000000001';

interface Extra {
  former?: string;
  link?: string;
}

function supplier(id: string, name: string, extra: Extra = {}): unknown[] {
  const names = extra.former ? [[extra.former, null, null]] : [];
  // Links are positions in `versions` and `fields`, as the api sends them.
  const [version, field] = (extra.link ?? '0:0').split(':').map(Number);
  return [id, name, null, null, null, null, null, names, [[version, field, 0]], []];
}

const SNAPSHOT = {
  catalog: {
    suppliers: [
      supplier(ID, 'אֲרִיאֵל, יועצים בע"מ', { former: 'שם ישן' }),
      supplier('s2', 'אחר', { link: '1:1' }),
    ],
    registries: [
      ['r1', 'מאגר ייעוץ'],
      ['r2', 'מאגר הנדסה'],
    ],
    versions: [
      ['v1', 0],
      ['v2', 1],
    ],
    fields: [
      ['f1', 0, 'x'],
      ['f2', 1, 'y'],
    ],
    categories: [
      ['c1', 'תכנון עירוני', null],
      ['c2', 'חשמל', null],
    ],
    fieldCategories: [
      ['f1', 'c1'],
      ['f2', 'c2'],
    ],
  },
};

describe('normalize', () => {
  it('drops niqqud and punctuation', () => {
    assert.equal(normalize('אֲרִיאֵל, בע"מ!'), 'אריאל בעמ');
  });
});

describe('searchSuppliers by number', () => {
  const withNumbers = {
    catalog: { ...SNAPSHOT.catalog, identifiers: [[1, '512345678']] },
  };

  it('reads a whole, formatted, labelled or partial number', () => {
    assert.equal(numberQuery('ח.פ. 51-234567-8'), '512345678');
    assert.equal(numberQuery('0512345678'), '512345678');
    assert.equal(numberQuery('512'), null);
    assert.equal(numberQuery('אריאל 2000'), null);
  });

  it('finds the supplier at the number row position', () => {
    for (const query of ['512345678', '51-234567-8', 'ח"פ 2345']) {
      assert.deepEqual(
        searchSuppliers(withNumbers, query).map((h) => h.id),
        ['s2'],
      );
    }
    assert.deepEqual(searchSuppliers(withNumbers, '9999'), []);
    assert.deepEqual(searchSuppliers(SNAPSHOT, '512345678'), []);
  });
});

describe('searchSuppliers', () => {
  it('matches part of a name with or without niqqud and punctuation', () => {
    for (const query of ['אריאל', 'אֲרִיאֵל', 'ארי,אל', 'יועצים']) {
      assert.deepEqual(
        searchSuppliers(SNAPSHOT, query).map((h) => h.id),
        [ID],
      );
    }
  });

  it('matches a former name, a category and a registry', () => {
    for (const query of ['שם ישן', 'תכנון', 'מאגר ייעוץ']) {
      assert.deepEqual(
        searchSuppliers(SNAPSHOT, query).map((h) => h.id),
        [ID],
      );
    }
  });

  it('returns the documented shape', () => {
    assert.deepEqual(searchSuppliers(SNAPSHOT, 'אחר'), [
      {
        id: 's2',
        name: 'אחר',
        categories: ['חשמל'],
        registries: ['מאגר הנדסה'],
        page: '#/supplier/s2',
      },
    ]);
  });

  it('returns at most 10 and nothing for an empty query or empty catalog', () => {
    const many = Array.from({ length: 25 }, (_, i) => supplier(`s${String(i)}`, 'חברה'));
    assert.equal(searchSuppliers({ catalog: { suppliers: many } }, 'חברה').length, 10);
    assert.deepEqual(searchSuppliers(SNAPSHOT, '  '), []);
    assert.deepEqual(searchSuppliers({ access: {} }, 'חברה'), []);
    assert.deepEqual(searchSuppliers(null, 'חברה'), []);
  });
});

describe('runTool validation', () => {
  it('describes each tool in one line', () => {
    assert.deepEqual(
      TOOLS.map((t) => t.name),
      [
        'search_suppliers',
        'supplier_detail',
        'home_overview',
        'admin_overview',
        'last_approaches',
        'load_control',
        'addresses_to_check',
        'pending_identifier_candidates',
        'guide_search',
        'guide_process',
        'waiting_for_me',
        'current_threshold',
        'propose_supplier_status',
        'propose_engagement_request',
        'propose_identifier_decision',
      ],
    );
    for (const tool of TOOLS)
      assert.ok(tool.description.length > 0 && !tool.description.includes('\n'));
  });

  it('rejects unknown tools and bad input without any call', async () => {
    let calls = 0;
    const fetcher: typeof fetch = () => {
      calls += 1;
      return Promise.resolve(Response.json({}));
    };
    const ctx: ToolContext = {
      env: { url: 'https://p.test', publicKey: 'pk', secretKey: 'sk' },
      token: 't',
      fetcher,
    };
    const bad: [string, unknown][] = [
      ['nope', {}],
      ['supplier_detail', { supplier_id: 'not-a-uuid' }],
      ['supplier_detail', {}],
      ['search_suppliers', {}],
      ['search_suppliers', { query: 5 }],
      ['home_overview', 'x'],
      ['home_overview', null],
      ['admin_overview', 'x'],
      ['last_approaches', {}],
    ];
    for (const [name, input] of bad) {
      assert.equal((await runTool(name, input, ctx)).isError, true, name);
    }
    assert.equal(calls, 0);
  });
});
