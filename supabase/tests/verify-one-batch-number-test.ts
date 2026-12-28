// 20270102000200: the one batch number Menash decided on becomes verified; another number that was
// accepted in the same moment stays as it was (#546).
import assert from 'node:assert/strict';
import { it } from 'node:test';

import { ACCESS_FIXTURE, SUPPLIER, USERS } from './access-fixture.ts';
import { applyMigrations, migratedDatabase } from './pglite.ts';

const BEFORE = '20270102000100';
const NUMBERS = [
  { id: '54500000-0000-4000-8000-000000000001', value: '514698349' },
  { id: '54500000-0000-4000-8000-000000000002', value: '513396234' },
];

it('verifies that number only, in the name of who accepted it', async () => {
  const db = await migratedDatabase({ until: BEFORE });
  try {
    await db.exec(ACCESS_FIXTURE);
    for (const { id, value } of NUMBERS) {
      await db.exec(`
        insert into public.supplier_identifiers (id, supplier_id, scheme, value, source)
          values ('${id}', '${SUPPLIER}', 'company', '${value}', 'companies_registrar');
        insert into public.identifier_candidates (supplier_id, scheme, value, source,
          registrar_name, searched_name, status, decided_by, decided_at, identifier_id)
          values ('${SUPPLIER}', 'company', '${value}', 'companies_registrar', 'א', 'ספק',
            'accepted', '${USERS.admin}', '2026-11-17 18:56+00', '${id}');`);
    }
    await applyMigrations(db, { after: BEFORE });
    const { rows } = await db.query(
      `select value, verified_by from public.supplier_identifiers
        where review_status = 'verified'`,
    );
    assert.deepEqual(rows, [{ value: '514698349', verified_by: USERS.admin }]);
  } finally {
    await db.close();
  }
});
