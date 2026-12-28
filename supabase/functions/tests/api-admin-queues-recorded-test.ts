import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { companyNumber, SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import { harness, routeOutcome, sqlOutcome, type Harness } from './api-support.ts';
import { recording, stable, replayDay } from './golden-support.ts';

replayDay('api-admin-queues');

// The identifier candidate and threshold proposal routes for every role, against what the
// dropped decide_identifier_candidate and decide_threshold_proposal did to an identical row:
// same outcome, same row (golden-support.ts, recording()).

const g = recording('api-admin-queues');

const MISSING = '40000000-0000-0000-0000-0000000000ff';
const BASE = '/admin-queues';

const SECOND_ADMIN = '10000000-0000-0000-0000-0000000000a2';

describe('identifier candidate decisions answer as the SQL function did', () => {
  let h: Harness;
  let serial = 0;
  before(async () => {
    h = await harness();
    // The function was recorded before the rule of one admin (#527), so a second one is here.
    await h.pg.exec(`insert into auth.users (id) values ('${SECOND_ADMIN}');
      insert into public.profiles (user_id, first_name, last_name, email, job_title, purpose,
        status, reviewed_at) values ('${SECOND_ADMIN}', 'second', 'test', 'second@example.test',
        'staff', 'testing access', 'active', now());
      insert into public.role_grants (user_id, role) values ('${SECOND_ADMIN}', 'admin');`);
  });
  after(async () => {
    await h.close();
  });

  async function candidate(value = companyNumber(++serial), supplier = SUPPLIER) {
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.identifier_candidates (supplier_id, scheme, value, source,
        registrar_name, registrar_status, searched_name)
      values ($1, 'company', $2, 'companies_registrar', 'חברה בע"מ', 'פעילה', 'ספק')
      returning id`,
      [supplier, value],
    );
    return rows[0]?.id ?? '';
  }
  async function row(id: string) {
    const { rows } = await h.pg.query<Record<string, unknown>>(
      `select c.status, c.decided_by, c.decided_at is not null as decided,
        c.identifier_id is not null as has_identifier,
        i.scheme, i.source, i.review_status, i.created_by, i.registrar_name, i.registrar_status,
        i.checked_at = c.found_at as checked_at_kept
      from public.identifier_candidates c
      left join public.supplier_identifiers i on i.id = c.identifier_id where c.id = $1`,
      [id],
    );
    return rows[0];
  }
  const old = (user: string, id: string, accept: boolean) =>
    sqlOutcome(h, user, {
      sql: 'select public.decide_identifier_candidate($1, $2)',
      args: [id, accept],
    });
  const route = (user: string, id: string, accept: boolean) =>
    routeOutcome(h, user, {
      path: `${BASE}/identifier-candidates/decide`,
      body: { candidate: id, accept },
    });

  it('accepts and dismisses the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const accept of [true, false]) {
        const [a, b] = [await candidate(), await candidate()];
        const label = `${role}, accept ${String(accept)}`;
        const before = await g.was(label, async () => [await old(user, a, accept), await row(a)]);
        assert.deepEqual(stable([await route(user, b, accept), await row(b)]), before, label);
      }
    }
  });

  it('answers 404 for a missing or already decided candidate, like the function', async () => {
    const decided = await candidate();
    assert.equal(await route(USERS.admin, decided, false), 'ok');
    for (const [name, id] of Object.entries({ missing: MISSING, decided })) {
      const before = await g.was(`candidate ${name}`, () => old(USERS.admin, id, true));
      assert.equal(await route(USERS.admin, id, true), before);
      assert.equal(await route(USERS.admin, id, true), 'reason:already_decided');
    }
  });

  it('answers 409 and keeps the candidate pending for a number of another supplier', async () => {
    const taken = companyNumber(900001);
    const other = '40000000-0000-0000-0000-0000000000d1';
    const second = '40000000-0000-0000-0000-0000000000d2';
    await h.pg.exec(`insert into public.suppliers (id, display_name) values
      ('${other}', 'ספק אחר'), ('${second}', 'ספק שני');
      insert into public.supplier_identifiers (supplier_id, scheme, value) values
      ('${other}', 'company', '${taken}')`);
    const [a, b] = [await candidate(taken), await candidate(taken, second)];
    const refused = await route(USERS.admin, b, true);
    assert.equal(refused, await g.was('candidate taken', () => old(USERS.admin, a, true)));
    assert.equal(refused, 'reason:identifier_taken');
    assert.equal((await row(b))?.status, 'pending');
  });

  // Production found_at has microseconds; a copy through a JavaScript Date lost them and the
  // registry trigger refused the accept with 42501 (5.12.2026).
  it('accepts a candidate found at a time with microseconds', async () => {
    const id = await candidate();
    await h.pg.query(
      `update public.identifier_candidates set found_at = '2026-12-01 10:00:00.123456+00'
      where id = $1`,
      [id],
    );
    assert.equal(await route(USERS.admin, id, true), 'ok');
    const decided = await row(id);
    assert.deepEqual([decided?.status, decided?.checked_at_kept], ['accepted', true]);
  });

  it('returns the new identifier id, or null for a dismissal', async () => {
    const [accepted, dismissed] = [await candidate(), await candidate()];
    const call = async (id: string, accept: boolean) => {
      const init = { method: 'POST', body: JSON.stringify({ candidate: id, accept }) };
      const token = await h.token(USERS.admin);
      const response = await h.request(`${BASE}/identifier-candidates/decide`, token, init);
      return (await response.json()) as { id: string | null };
    };
    assert.match((await call(accepted, true)).id ?? '', /^[0-9a-f-]{36}$/u);
    assert.equal((await call(dismissed, false)).id, null);
  });
});

describe('threshold proposal decisions answer as the SQL function did', () => {
  let h: Harness;
  let serial = 0;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  async function proposal() {
    const month = serial++;
    const year = String(2040 + Math.floor(month / 12));
    const from = `${year}-${String((month % 12) + 1).padStart(2, '0')}-16`;
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.threshold_proposals (valid_from, index_value, no_tender_max, zuta4_max,
        zuta6_max, source) values ($1, 100, 1000, 2000, 3000, 'מדד') returning id`,
      [from],
    );
    return rows[0]?.id ?? '';
  }
  async function row(id: string) {
    const { rows } = await h.pg.query<Record<string, unknown>>(
      `select p.status, p.decided_by, p.decided_at is not null as decided, p.decision_note,
        p.threshold_id is not null as has_threshold, t.is_official, t.created_by,
        t.valid_until = (p.valid_from + interval '1 month' - interval '1 day')::date as month_end
      from public.threshold_proposals p
      left join public.thresholds t on t.id = p.threshold_id where p.id = $1`,
      [id],
    );
    return rows[0];
  }
  interface Choice {
    readonly approve: boolean;
    readonly note: string | null;
  }
  const old = (user: string, id: string, { approve, note }: Choice) =>
    sqlOutcome(h, user, {
      sql: 'select public.decide_threshold_proposal($1, $2, $3)',
      args: [id, approve, note],
    });
  const route = (user: string, id: string, { approve, note }: Choice) =>
    routeOutcome(h, user, {
      path: `${BASE}/threshold-proposals/decide`,
      body: { proposal: id, approve, note },
    });

  const CASES: [string, boolean, string | null][] = [
    ['approve', true, null],
    ['approve with a note', true, '  אושר בתנאי  '],
    ['approve with a bad note', true, 'x'],
    ['reject without a note', false, null],
    ['reject with a bad note', false, 'x'],
    ['reject with a note', false, ' סיבה טובה '],
  ];

  it('approves and rejects the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      for (const [name, approve, note] of CASES) {
        const [a, b] = [await proposal(), await proposal()];
        const label = `${role}: ${name}`;
        const choice = { approve, note };
        const before = await g.was(label, async () => [await old(user, a, choice), await row(a)]);
        assert.deepEqual(stable([await route(user, b, choice), await row(b)]), before, label);
      }
    }
  });

  it('answers 404 for a missing or already decided proposal, like the function', async () => {
    const decided = await proposal();
    const approve = { approve: true, note: null };
    assert.equal(await route(USERS.admin, decided, approve), 'ok');
    for (const [name, id] of Object.entries({ missing: MISSING, decided })) {
      const refused = await route(USERS.admin, id, approve);
      assert.equal(refused, await g.was(`proposal ${name}`, () => old(USERS.admin, id, approve)));
      assert.equal(refused, 'reason:already_decided');
    }
  });
});
