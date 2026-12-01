// Search a supplier by its company, nonprofit or VAT dealer number (issue #364).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildCatalog } from '../src/catalog-model.ts';
import { filterCatalog, type Filters } from '../src/catalog-filter.ts';
import { identifierDigits, identifierMatches } from '../src/catalog-search.ts';
import { compactCatalog } from '../src/data/compact-catalog.ts';
import { DataError } from '../src/data/client.ts';
import { SUPPLIER, wireCatalog } from './catalog-fixture.ts';

const FILTERS: Filters = {
  query: '',
  registry: '',
  field: '',
  category: '',
  subcategory: '',
  unit: '',
  validity: '',
  identifier: '',
  venue: '',
  showInactive: false,
  showClosed: false,
  today: '2026-11-16',
};

function catalog(identifiers: unknown, inactive = false) {
  const wire = wireCatalog();
  const [row] = wire.suppliers;
  assert.ok(row);
  const supplier: unknown[] = [...row];
  if (inactive) {
    supplier[3] = 'inactive';
    supplier[11] = ['נסגר', null, '2026-09-01'];
  }
  return buildCatalog(compactCatalog({ ...wire, suppliers: [supplier], identifiers }));
}

const found = (query: string, identifiers: unknown = [[0, '512345678']]) =>
  filterCatalog(catalog(identifiers), { ...FILTERS, query }).map((s) => s.id);

describe('identifier digits', () => {
  it('reads a number with dashes, spaces, a label or leading zeros', () => {
    assert.equal(identifierDigits('51-234567-8'), '512345678');
    assert.equal(identifierDigits(' 51 234 567 8 '), '512345678');
    assert.equal(identifierDigits('ח.פ. 512345678'), '512345678');
    assert.equal(identifierDigits('ח"פ: 51-2345'), '512345');
    assert.equal(identifierDigits('ע.ר 580012345'), '580012345');
    assert.equal(identifierDigits('עוסק מורשה 300000001'), '300000001');
    assert.equal(identifierDigits('0512345678'), '512345678');
  });

  it('leaves names, mixed text and very short numbers to the name search', () => {
    assert.equal(identifierDigits('ניקיון 2000'), null);
    assert.equal(identifierDigits('512'), null);
    assert.equal(identifierDigits('000512'), null);
    assert.equal(identifierDigits(''), null);
    assert.equal(identifierDigits('ח.פ.'), null);
  });

  it('matches a stored number that contains the digits, ignoring its leading zeros', () => {
    assert.ok(identifierMatches(['512345678'], '2345'));
    assert.ok(identifierMatches(['012345'], '12345'));
    assert.ok(!identifierMatches(['512345678'], '9999'));
    assert.ok(!identifierMatches(['512345678'], null));
  });
});

describe('catalog search by number', () => {
  it('keeps each number with the supplier its position names', () => {
    const [supplier] = catalog([[0, '512345678']]);
    assert.deepEqual(supplier?.identifiers, ['512345678']);
  });

  it('reads a catalog from a database that sends no numbers yet', () => {
    const [supplier] = catalog(undefined);
    assert.deepEqual(supplier?.identifiers, []);
  });

  it('rejects a number whose supplier position is not in the catalog', () => {
    assert.throws(() => catalog([[5, '512345678']]), DataError);
  });

  it('finds a supplier by a whole, formatted or partial number', () => {
    assert.deepEqual(found('512345678'), [SUPPLIER]);
    assert.deepEqual(found('51-234567-8'), [SUPPLIER]);
    assert.deepEqual(found('ח.פ. 51-2345'), [SUPPLIER]);
    assert.deepEqual(found('4567'), [SUPPLIER]);
    assert.deepEqual(found('0512345678'), [SUPPLIER]);
  });

  it('does not find a supplier by another number or by too few digits', () => {
    assert.deepEqual(found('9876'), []);
    assert.deepEqual(found('512'), []);
    assert.deepEqual(found('512345678', []), []);
  });

  it('finds an inactive supplier by its own number, as by its own name', () => {
    const rows = catalog([[0, '580012345']], true);
    assert.equal(filterCatalog(rows, FILTERS).length, 0);
    assert.equal(filterCatalog(rows, { ...FILTERS, query: '58-0012345' }).length, 1);
  });
});
