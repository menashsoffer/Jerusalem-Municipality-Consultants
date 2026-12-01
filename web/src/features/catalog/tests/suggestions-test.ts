import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Membership, Supplier } from '../../../catalog-model.ts';
import { suggest, type SuggestionCategory } from '../model/suggestions.ts';

/** A membership in `cat`; `unit` doubles as unit id and name, empty means no unit. */
function m(cat: string, parent: string | null, unit = ''): Membership {
  return {
    categories: [
      { categoryId: cat, categoryName: cat, parentCategoryId: parent, parentCategoryName: '' },
    ],
    unitId: unit === '' ? null : unit,
    unit,
  } as unknown as Membership;
}

function s(
  id: string,
  memberships: Membership[] = [],
  opts: { aliases?: string[]; off?: true; numbers?: string[] } = {},
) {
  return {
    id,
    name: id,
    aliases: opts.aliases ?? [],
    identifiers: opts.numbers ?? [],
    inactive: opts.off ? { reason: 'x', source: null, changedOn: null } : null,
    memberships,
  } as unknown as Supplier;
}

const cats: SuggestionCategory[] = [
  { id: 'p', name: 'הדרכה', parentId: null, synonyms: ['הרצאות'] },
  { id: 'p1', name: 'הדרכת מנהלים', parentId: 'p', synonyms: [] },
];

describe('suggest', () => {
  it('returns three groups with at most 4 items each', () => {
    const many = ['אא', 'אב', 'אג', 'אד', 'אה', 'או'].map((id) => s(id));
    const result = suggest('א', many, []);
    assert.deepEqual(Object.keys(result), ['categories', 'suppliers', 'units']);
    assert.equal(result.suppliers.length, 4);
  });

  it('matches categories by name and synonym with active counts and sub-categories', () => {
    const list = [
      s('a', [m('p1', 'p', 'u1')]),
      s('b', [m('p', null, 'u1')]),
      s('c', [m('p', null, 'u1')], { off: true }),
    ];
    const byName = suggest('הדרכ', list, cats).categories;
    assert.deepEqual(byName, [
      { id: 'p', name: 'הדרכה', count: 2 },
      { id: 'p1', name: 'הדרכת מנהלים', count: 1 },
    ]);
    assert.deepEqual(suggest('הרצאו', list, cats).categories, [
      { id: 'p', name: 'הדרכה', count: 2 },
    ]);
  });

  it('matches suppliers by name and alias with their unit', () => {
    const list = [s('חברה', [m('p', null, 'אגף')], { aliases: ['שם קודם'] }), s('אחר')];
    assert.deepEqual(suggest('חבר', list, []).suppliers, [
      { id: 'חברה', name: 'חברה', unit: 'אגף' },
    ]);
    assert.equal(suggest('קודם', list, []).suppliers[0]?.id, 'חברה');
    assert.equal(suggest('אחר', list, []).suppliers[0]?.unit, '');
  });

  it('matches units, deduplicated by id', () => {
    const list = [s('a', [m('p', null, 'אגף חינוך')]), s('b', [m('p', null, 'אגף חינוך')])];
    assert.deepEqual(suggest('חינוך', list, []).units, [{ id: 'אגף חינוך', name: 'אגף חינוך' }]);
  });

  it('ranks prefix matches before contains-matches and returns exactly 4', () => {
    const names = ['xבית', 'yבית', 'zבית', 'wבית', 'בית ג', 'בית א'];
    const result = suggest(
      'בית',
      names.map((n) => s(n)),
      [],
    ).suppliers;
    assert.deepEqual(
      result.map((x) => x.name),
      ['בית א', 'בית ג', 'wבית', 'xבית'],
    );
  });

  it('returns empty groups for empty, whitespace and no match', () => {
    const list = [s('a', [m('p', null, 'אגף')])];
    const empty = { categories: [], suppliers: [], units: [] };
    assert.deepEqual(suggest('', list, cats), empty);
    assert.deepEqual(suggest('   ', list, cats), empty);
    assert.deepEqual(suggest('zzz', list, cats), empty);
  });

  it('follows normalize for quotes, niqqud and case', () => {
    // normalize splits at niqqud marks, so they only match when present on both sides
    const list = [s('ACME Ltd'), s('חברת "שלום"'), s('חֶבְרַת')];
    assert.equal(suggest('acme', list, []).suppliers.length, 1);
    assert.equal(suggest('שלום', list, []).suppliers.length, 1);
    assert.equal(suggest('חֶבְרַת', list, []).suppliers.length, 1);
  });
});

describe('suggest by number', () => {
  const list = [
    s('ספק ב', [m('p1', 'p', 'u')], { numbers: ['580012345'] }),
    s('ספק א', [], { numbers: ['512345678'] }),
    s('ספק ג', [], { numbers: ['300001234'] }),
    s('ספק ד', [], { numbers: ['234500000'] }),
    s('אחר'),
  ];

  it('suggests the suppliers whose number holds the digits, start matches first', () => {
    const result = suggest('ח.פ. 51-2345', list, cats);
    assert.deepEqual(result.suppliers, [{ id: 'ספק א', name: 'ספק א', unit: '' }]);
    assert.deepEqual(
      suggest('2345', list, cats).suppliers.map((x) => x.id),
      ['ספק ד', 'ספק א', 'ספק ב'],
    );
    assert.deepEqual(suggest('058-0012', list, cats).suppliers[0], {
      id: 'ספק ב',
      name: 'ספק ב',
      unit: 'u',
    });
  });

  it('offers no categories or units for a number, and none for too few digits', () => {
    const result = suggest('5800', list, cats);
    assert.deepEqual([result.categories, result.units], [[], []]);
    assert.deepEqual(suggest('580', list, cats).suppliers, []);
  });
});
