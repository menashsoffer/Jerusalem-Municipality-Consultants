import assert from 'node:assert/strict';
import { it } from 'node:test';

import { supplierDetail } from '../src/data/supplier-detail.ts';
import { compactCatalog } from '../src/data/compact-catalog.ts';
import { SUPPLIER, wireCatalog, wireDetail } from './catalog-fixture.ts';

const AUDIT = {
  id: 1,
  row_id: 'deleted',
  table_name: 'supplier_contacts',
  operation: 'DELETE',
  changes: { supplier_id: { old: SUPPLIER, new: null } },
  created_at: '2026-11-12T12:00:00Z',
};

it('loads identifiers, contacts and permitted audit in one request, including deleted rows', async () => {
  const cached = compactCatalog(wireCatalog());
  for (const audit of [null, [AUDIT]]) {
    const asked: string[] = [];
    const load = (supplierId: string) => {
      asked.push(supplierId);
      return Promise.resolve(wireDetail({ audit }));
    };
    const detail = await supplierDetail(cached, SUPPLIER, load);
    assert.deepEqual(asked, [SUPPLIER]);
    assert.equal(detail.supplier.display_name, 'שם נוכחי');
    assert.deepEqual(detail.audit, audit);
    assert.deepEqual(
      detail.contacts.map((row) => [row.value, row.is_valid, row.supplier_id]),
      [['bad', false, SUPPLIER]],
    );
  }
});

it('rejects an invalid or unknown supplier without requesting data, and validates the reply', async () => {
  const cached = compactCatalog(wireCatalog());
  let requests = 0;
  const load = () => {
    requests++;
    return Promise.resolve({ identifiers: 'bad', audit: null });
  };
  await assert.rejects(supplierDetail(cached, 'invalid', load));
  await assert.rejects(supplierDetail(cached, '40000000-0000-0000-0000-000000000099', load));
  assert.equal(requests, 0);
  await assert.rejects(supplierDetail(cached, SUPPLIER, load));
  assert.equal(requests, 1);
});
