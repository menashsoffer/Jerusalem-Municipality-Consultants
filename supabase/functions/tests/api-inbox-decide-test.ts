import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';

import { ACCESS_FIXTURE, USERS } from '../../tests/access-fixture.ts';
import type { BulkResult } from '../api/domains/admin-queues/bulk-schemas.ts';
import type { Inbox } from '../api/domains/admin-queues/inbox-schemas.ts';
import { sameName } from '../api/domains/admin-queues/names.ts';
import { get, harness, post, type Harness } from './api-support.ts';

// POST /api/admin-queues/inbox/decide (#517): several decisions, each on its own.

const supplier = (n: number) => `51700000-0000-4000-8000-00000000000${String(n)}`;
const candidate = (n: number) => `51700000-0000-4000-8000-00000000010${String(n)}`;
const kind = (n: number) => `51700000-0000-4000-8000-00000000020${String(n)}`;
const MISSING = '51700000-0000-4000-8000-000000000999';

// Suppliers 1 and 2 have the registry's name, 3 a similar one, 4 two numbers that wait, and
// 5 a number that already belongs to supplier 6.
const FIXTURE = `
  insert into public.suppliers (id, display_name) values
    ('${supplier(1)}', 'יועצי העיר'), ('${supplier(2)}', 'מודדי הבירה'),
    ('${supplier(3)}', 'שמאי ירושלים'), ('${supplier(4)}', 'אדריכלי הנוף'),
    ('${supplier(5)}', 'מהנדסי הגשר'), ('${supplier(6)}', 'אחר');
  insert into public.identifier_candidates (id, supplier_id, scheme, value, source,
    registrar_name, registrar_status, searched_name) values
    ('${candidate(1)}', '${supplier(1)}', 'company', '513396234', 'companies_registrar',
      'יועצי העיר בע"מ', 'פעילה', 'יועצי העיר'),
    ('${candidate(2)}', '${supplier(2)}', 'company', '514000009', 'companies_registrar',
      'מודדי הבירה בע"מ', 'פעילה', 'מודדי הבירה'),
    ('${candidate(3)}', '${supplier(3)}', 'company', '514000017', 'companies_registrar',
      'שמאי ירושלים והסביבה בע"מ', 'פעילה', 'שמאי ירושלים'),
    ('${candidate(4)}', '${supplier(4)}', 'company', '514000025', 'companies_registrar',
      'אדריכלי הנוף בע"מ', 'פעילה', 'אדריכלי הנוף'),
    ('${candidate(5)}', '${supplier(4)}', 'company', '514000033', 'companies_registrar',
      'אדריכלי הנוף בע"מ', 'מחוקה', 'אדריכלי הנוף'),
    ('${candidate(6)}', '${supplier(5)}', 'company', '514000041', 'companies_registrar',
      'מהנדסי הגשר בע"מ', 'פעילה', 'מהנדסי הגשר');
  insert into public.supplier_identifiers (supplier_id, scheme, value)
    values ('${supplier(6)}', 'company', '514000041');
  insert into public.kind_suggestions (id, supplier_id, suggested_kind, strength, reasons) values
    ('${kind(1)}', '${supplier(1)}', 'company', 'strong', '[{"source":"name","kind":"company"}]'),
    ('${kind(2)}', '${supplier(2)}', 'company', 'strong', '[{"source":"name","kind":"company"}]'),
    ('${kind(3)}', '${supplier(3)}', 'company', 'strong', '[{"source":"name","kind":"company"}]');
`;

describe('api /admin-queues/inbox/decide', () => {
  let h: Harness;
  const decide = async (user: string, body: object) => {
    const path = '/admin-queues/inbox/decide';
    const { results } = (await post(h, user, { path, body })) as BulkResult;
    return results.map(({ id, outcome }) => [id, outcome]);
  };
  const waiting = async () => {
    const { items } = (await get(h, USERS.admin, '/admin-queues/inbox')) as Inbox;
    return items;
  };
  const count = async (query: string) =>
    (await h.pg.query<{ n: number }>(`select count(*)::int as n from ${query}`)).rows[0]?.n;

  beforeEach(async () => {
    await (h as Harness | undefined)?.close();
    h = await harness(ACCESS_FIXTURE + FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  it('says in the inbox which items may be decided together', async () => {
    const items = await waiting();
    const bulk = items.filter((item) => item.bulk).map((item) => item.id);
    const wanted = [1, 2, 6].map(candidate).concat([1, 2, 3].map(kind));
    assert.deepEqual(bulk.sort(), wanted.sort());
    const first = items.find((item) => item.id === candidate(1));
    assert.equal(first?.registered, 'יועצי העיר בע"מ');
    assert.equal(first.registrar_status, 'פעילה');
  });

  it('accepts identical names and stamps each one with who decided', async () => {
    const ids = [candidate(1), candidate(2)];
    const done = await decide(USERS.admin, { type: 'identifier', ids, accept: true });
    assert.deepEqual(
      done,
      ids.map((id) => [id, 'done']),
    );
    assert.equal(
      await count(`public.identifier_candidates where status = 'accepted'
        and decided_by = '${USERS.admin}' and decided_at is not null and identifier_id is not null`),
      2,
    );
    assert.equal(
      await count(`public.supplier_identifiers where value in ('513396234', '514000009')`),
      2,
    );
  });

  it('verifies what the only admin accepts, and leaves it to another person once there are two', async () => {
    const verified = `public.supplier_identifiers where review_status = 'verified'
      and verified_by = '${USERS.admin}' and verified_at is not null`;
    await decide(USERS.admin, { type: 'identifier', ids: [candidate(1)], accept: true });
    assert.equal(await count(`${verified} and value = '513396234'`), 1);
    await h.pg.exec(`insert into public.role_grants (user_id, role)
      values ('${USERS.editor}', 'admin')`);
    const second = await decide(USERS.admin, {
      type: 'identifier',
      ids: [candidate(2)],
      accept: true,
    });
    assert.deepEqual(second, [[candidate(2), 'done']]);
    assert.equal(await count(verified), 1);
  });

  it('refuses a similar name and a supplier with two numbers, and still does the rest', async () => {
    const ids = [candidate(3), candidate(4), candidate(6), MISSING, candidate(1)];
    assert.deepEqual(await decide(USERS.admin, { type: 'identifier', ids, accept: true }), [
      [candidate(3), 'one_by_one'],
      [candidate(4), 'one_by_one'],
      [candidate(6), 'taken'],
      [MISSING, 'already_decided'],
      [candidate(1), 'done'],
    ]);
    const left = (await waiting()).filter((item) => item.type === 'identifier');
    assert.equal(left.length, 5);
  });

  it('leaves a number with a wrong check digit to its own screen', async () => {
    await h.pg.exec(`update public.identifier_candidates set value = '512345678'
      where id = '${candidate(1)}'`);
    const ids = [candidate(1), candidate(2)];
    assert.deepEqual(await decide(USERS.admin, { type: 'identifier', ids, accept: true }), [
      [candidate(1), 'one_by_one'],
      [candidate(2), 'done'],
    ]);
  });

  it('dismisses in bulk under the same rule', async () => {
    const ids = [candidate(1), candidate(3)];
    assert.deepEqual(await decide(USERS.admin, { type: 'identifier', ids, accept: false }), [
      [candidate(1), 'done'],
      [candidate(3), 'one_by_one'],
    ]);
    assert.equal(await count(`public.identifier_candidates where status = 'dismissed'`), 1);
  });

  it('decides kinds, and skips one that was decided or is known by now', async () => {
    await h.pg.exec(`set session_replication_role = replica;
      update public.suppliers set entity_kind = 'company' where id = '${supplier(3)}';
      set session_replication_role = origin;`);
    const [one, two, three] = [kind(1), kind(2), kind(3)];
    const accept = (ids: string[], yes = true) =>
      decide(USERS.admin, { type: 'kind', ids, accept: yes });
    assert.deepEqual(await accept([two], false), [[two, 'done']]);
    assert.deepEqual(await accept([one, one, two, three]), [
      [one, 'done'],
      [two, 'already_decided'],
      [three, 'already_decided'],
    ]);
    assert.equal(
      await count(`public.suppliers where id = '${supplier(1)}' and entity_kind = 'company'`),
      1,
    );
  });

  it('reports an unexpected failure on its item, logs it and goes on', async () => {
    await h.pg.exec(`create function private.break_one() returns trigger language plpgsql as $$
        begin raise exception 'boom' using errcode = 'XX000'; end $$;
      create trigger break_one before update on public.kind_suggestions for each row
        when (old.id = '${kind(1)}') execute function private.break_one();`);
    const ids = [kind(1), kind(2)];
    assert.deepEqual(await decide(USERS.admin, { type: 'kind', ids, accept: false }), [
      [kind(1), 'failed'],
      [kind(2), 'done'],
    ]);
    assert.equal(h.logged.at(-1)?.status, 500);
  });

  it('refuses every role that may not decide, and changes nothing', async () => {
    const { admin: _admin, ...others } = USERS;
    for (const [role, user] of Object.entries(others)) {
      const body = { type: 'identifier', ids: [candidate(1)], accept: true };
      await assert.rejects(decide(user, body), { code: '42501' }, role);
    }
    const body = { type: 'kind', ids: [kind(1)], accept: true };
    await assert.rejects(decide(USERS.viewer, body), { code: '42501' });
    assert.equal(await count(`public.kind_suggestions where status = 'pending'`), 3);
    assert.equal(await count(`public.identifier_candidates where status = 'pending'`), 6);
  });

  it('refuses an empty list, more than 50 and a type that is decided one by one', async () => {
    const bad = [
      { type: 'kind', ids: [], accept: true },
      { type: 'kind', ids: Array.from({ length: 51 }, () => MISSING), accept: true },
      { type: 'document', ids: [MISSING], accept: true },
    ];
    for (const body of bad) {
      await assert.rejects(decide(USERS.admin, body), { message: 'invalid:input' });
    }
  });
});

describe('sameName', () => {
  it('ignores legal suffixes and punctuation only', () => {
    assert.equal(sameName('יועצי העיר', 'יועצי-העיר בע״מ'), true);
    assert.equal(sameName('יועצי העיר', 'יועצי העיר והסביבה'), false);
    assert.equal(sameName('יועצי העיר', null), false);
    assert.equal(sameName('בע"מ', 'עמותה'), false);
  });
});
