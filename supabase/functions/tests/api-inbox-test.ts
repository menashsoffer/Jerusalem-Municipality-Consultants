import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { ACCESS_FIXTURE, SUPPLIER, UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { INBOX_TYPES, type Inbox } from '../api/domains/admin-queues/inbox-schemas.ts';
import { get, harness, type Harness } from './api-support.ts';

// GET /api/admin-queues/inbox (#517): what each role sees, and that it agrees with the counts.

const OTHER_PENDING = '10000000-0000-0000-0000-000000000099';
const SUPPLIER_USER = '10000000-0000-0000-0000-000000000098';
const FIXTURE = `
  insert into auth.users (id) values ('${OTHER_PENDING}'), ('${SUPPLIER_USER}');
  insert into public.profiles (user_id, first_name, last_name, email, job_title, unit_id,
    purpose) values ('${OTHER_PENDING}', 'נועה', 'חדשה', 'x@test', 'רכזת',
    '${UNIT_2}', 'צריך גישה');
  insert into public.access_change_requests (user_id, kind, role, unit_id, reason)
    values ('${USERS.viewer}', 'add_role', 'editor', '${UNIT_1}', 'עבודה');
  insert into public.identifier_candidates (supplier_id, scheme, value, source, searched_name,
    found_at, status, decided_at) values
    ('${SUPPLIER}', 'company', '512345679', 'companies_registrar', 'ספק', '2026-01-02',
      'pending', null),
    ('${SUPPLIER}', 'company', '513396234', 'guidestar', 'ספק', '2026-01-01', 'dismissed', now());
  insert into public.kind_suggestions (supplier_id, suggested_kind, strength, reasons, created_at)
    values ('${SUPPLIER}', 'company', 'strong', '[{"source":"name","kind":"company"}]',
      '2026-01-01');
  insert into public.category_requests (proposed_name, description, created_by)
    values ('ייעוץ אקוסטי', 'חסר תחום', '${USERS.editor}');
  insert into public.supplier_accounts (user_id, supplier_id, role, status, method, proof_path)
    values ('${SUPPLIER_USER}', '${SUPPLIER}', 'owner', 'pending', 'document', 'a/b.pdf');
  insert into public.portal_people (user_id, first_name, last_name)
    values ('${SUPPLIER_USER}', 'דנה', 'ספקית');
  insert into public.supplier_documents (supplier_id, kind, storage_path, valid_until)
    values ('${SUPPLIER}', 'insurance', '${SUPPLIER}/a.pdf', '2027-12-31');
  insert into public.threshold_proposals (valid_from, index_value, no_tender_max, zuta4_max,
    zuta6_max, source) values ('2099-01-16', 104.5, 171000, 417000, 834000, 'CBS 2098-12');
  -- Triggers stamp created_at on insert, so the waits are set here.
  set session_replication_role = replica;
  update public.access_change_requests set created_at = '2026-01-06';
  update public.profiles set created_at = '2026-01-07' where user_id = '${USERS.pending}';
  update public.profiles set created_at = '2026-01-08' where user_id = '${OTHER_PENDING}';
  update public.threshold_proposals set created_at = '2026-01-09';
  update public.category_requests set created_at = '2026-01-03';
  update public.supplier_accounts set created_at = '2026-01-04';
  update public.supplier_documents set created_at = '2026-01-05';
  set session_replication_role = origin;
`;

describe('api /admin-queues/inbox', () => {
  let h: Harness;
  const inbox = async (user: string) => (await get(h, user, '/admin-queues/inbox')) as Inbox;
  before(async () => {
    h = await harness(ACCESS_FIXTURE + FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  it('gives an admin every type that waits, the longest wait first', async () => {
    const { types, items } = await inbox(USERS.admin);
    assert.deepEqual(types, [...INBOX_TYPES]);
    assert.deepEqual(
      items.map(({ type, name, what, value, source }) => [type, name, what, value, source]),
      [
        ['kind', 'ספק', 'company', null, 'strong'],
        ['identifier', 'ספק', 'company', '512345679', 'companies_registrar'],
        ['category', 'ייעוץ אקוסטי', null, null, null],
        ['link', 'ספק', 'pending', 'דנה ספקית', 'document'],
        ['document', 'ספק', 'insurance', '2027-12-31', null],
        ['access', 'viewer test', 'add_role', 'אגף 1', null],
        ['access', 'pending test', 'sign_up', 'אגף 1', null],
        ['access', 'נועה חדשה', 'sign_up', 'אגף 2', null],
        ['threshold', '2099-01-16', null, '171000.00', 'CBS 2098-12'],
      ],
    );
  });

  it('gives a unit manager only the access requests of the unit', async () => {
    const { types, items } = await inbox(USERS.manager);
    assert.deepEqual(types, ['access']);
    assert.deepEqual(
      items.map((i) => i.name),
      ['viewer test', 'pending test'],
    );
  });

  it('gives every other role no types and no rows', async () => {
    const { admin: _a, manager: _m, ...others } = USERS;
    for (const [role, user] of Object.entries(others)) {
      assert.deepEqual(await inbox(user), { types: [], items: [] }, role);
    }
    assert.deepEqual(await inbox(SUPPLIER_USER), { types: [], items: [] }, 'supplier');
  });

  it('agrees with the counters of overview/admin', async () => {
    for (const user of [USERS.admin, USERS.manager]) {
      const { items } = await inbox(user);
      const counts = (await get(h, user, '/overview/admin')) as Record<string, number>;
      const of = (...types: string[]) => items.filter((i) => types.includes(i.type)).length;
      assert.equal(of('access'), counts.users_pending);
      assert.equal(of('identifier'), counts.identifiers_pending ?? 0);
      assert.equal(of('category'), counts.categories_pending ?? 0);
      assert.equal(of('threshold'), counts.thresholds_pending ?? 0);
      assert.equal(of('link', 'document'), counts.supplier_links_pending ?? 0);
    }
  });

  it('refuses a caller without a token', async () => {
    assert.equal((await h.request('/admin-queues/inbox')).status, 401);
  });
});
