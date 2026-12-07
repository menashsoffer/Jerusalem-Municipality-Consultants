// Answers and withdrawals written straight to approach_responses as the signed-in user, as the
// api function does (#454): policies, column grants and the stage_response_* triggers carry the
// rules the old security definer functions kept. A sealed offer stays hidden from everyone else.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, UNIT_1, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { OTHER_SUPPLIER, PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';

const DENIED = { code: '42501' };
const INSERT = `insert into public.approach_responses (approach_id, answer, offer_amount,
  offer_includes_vat, decline_reason, note, file_path)
  values ($1, $2, $3::numeric, $4::boolean, $5, $6, $7) returning id`;
const STAFF = [USERS.admin, USERS.editor, USERS.manager, USERS.viewer, USERS.auditor];

describe('approach answers written as the user', () => {
  let db: PGlite;
  let mine = '';
  let theirs = '';
  const run = <T>(user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const day = async (offset: number) => {
    const { rows } = await db.query<{ d: string }>(
      "select ((now() at time zone 'Asia/Jerusalem')::date + $1::int)::text as d",
      [offset],
    );
    return rows[0]?.d ?? '';
  };
  async function approach(supplier: string, offset: number) {
    const request = randomUUID();
    await db.query(
      `insert into public.engagement_requests (id, unit_id, subject, subject_key,
         estimated_value, value_includes_vat) values ($1, $2, 'שני', 'consulting', 1000, true)`,
      [request, UNIT_1],
    );
    const { rows } = await db.query<{ id: string }>(
      `insert into public.supplier_approaches (request_id, supplier_id, approached_on, channel,
         respond_by) values ($1, $2, current_date - 10, 'portal', $3) returning id`,
      [request, supplier, await day(offset)],
    );
    return rows[0]?.id ?? '';
  }
  const file = async (supplier: string, id: string, name = 'a.pdf') => {
    const path = `${supplier}/offers/${id}/${name}`;
    await db.query(
      "insert into storage.objects (bucket_id, name) values ('supplier-documents', $1)",
      [path],
    );
    return path;
  };
  const offer = (user: string, id: string, ...rest: [amount: string | null, path: string | null]) =>
    run<{ id: string }>(user, INSERT, [id, 'offer', rest[0], true, null, null, rest[1]]);
  const decline = (user: string, id: string, ...rest: [reason?: string, note?: string]) =>
    run<{ id: string }>(user, INSERT, [
      id,
      'declined',
      null,
      null,
      rest[0] ?? 'no_capacity',
      rest[1] ?? null,
      null,
    ]);
  const current = async (id: string) =>
    (
      await db.query<{ n: number }>(
        'select count(*)::int as n from public.approach_responses where approach_id = $1 and withdrawn_at is null',
        [id],
      )
    ).rows[0]?.n;

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
    mine = await approach(SUPPLIER, 3);
    theirs = await approach(OTHER_SUPPLIER, 3);
  });
  after(async () => {
    await db.close();
  });

  it('saves an offer and a decline with the stamps the old function set', async () => {
    const path = await file(SUPPLIER, mine);
    const { rows } = await offer(PEOPLE.owner, mine, '1500.5', ` ${path}`.trim());
    const saved = await db.query<Record<string, unknown>>(
      'select source, created_by, account_id is not null as linked, offer_amount::text as amount from public.approach_responses where id = $1',
      [rows[0]?.id],
    );
    assert.deepEqual(saved.rows[0], {
      source: 'portal',
      created_by: PEOPLE.owner,
      linked: true,
      amount: '1500.50',
    });
    await assert.rejects(decline(PEOPLE.owner, mine), { message: 'reason:approach_answered' });
    await run(PEOPLE.owner, 'update public.approach_responses set withdrawn_at = now()');
    const again = await decline(PEOPLE.owner, mine);
    assert.equal(again.rows.length, 1);
    assert.equal(await current(mine), 1);
  });

  it('refuses a bad answer with the codes and reasons of the old function', async () => {
    const id = await approach(SUPPLIER, 5);
    const path = await file(SUPPLIER, id);
    const foreign = await file(OTHER_SUPPLIER, id, 'b.pdf');
    const bad = (message: string, amount: string | null, p: string | null) =>
      assert.rejects(offer(PEOPLE.owner, id, amount, p), { code: '22023', message });
    await bad('reason:approach_amount', null, path);
    await bad('reason:approach_amount', '-5', path);
    await bad('reason:approach_amount', '1000000000', path);
    await bad('reason:file_required', '10', null);
    await bad('reason:file_required', '10', foreign);
    await bad('reason:file_required', '10', `${SUPPLIER}/offers/${id}/missing.pdf`);
    await assert.rejects(decline(PEOPLE.owner, id, 'other'), { message: 'reason:reason_required' });
    // Like the old function, an unknown decline reason is left to the table's check.
    await assert.rejects(decline(PEOPLE.owner, id, 'bogus'), { code: '23514' });
    await assert.rejects(run(PEOPLE.owner, INSERT, [id, 'maybe', null, null, null, null, null]), {
      code: '22023',
    });
    assert.equal(await current(id), 0);
    assert.equal((await decline(PEOPLE.owner, id, 'other', 'הסבר')).rows.length, 1);
  });

  it('refuses a closed approach and a closed request', async () => {
    const past = await approach(SUPPLIER, -1);
    const closed = await approach(SUPPLIER, 4);
    await db.query(
      `update public.engagement_requests set status = 'cancelled'
       where id = (select request_id from public.supplier_approaches where id = $1)`,
      [closed],
    );
    for (const id of [past, closed]) {
      await assert.rejects(decline(PEOPLE.owner, id), { message: 'reason:approach_closed' });
    }
  });

  it('stops the 31st answer of a day', async () => {
    const quota = randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [quota]);
    await db.query(
      `insert into public.supplier_accounts (user_id, supplier_id, role, status, method, decided_at)
       values ($1, $2, 'member', 'active', 'invite', now())`,
      [quota, SUPPLIER],
    );
    for (let i = 0; i < 30; i++) {
      const id = await approach(SUPPLIER, 2);
      await decline(quota, id);
    }
    await assert.rejects(decline(quota, await approach(SUPPLIER, 2)), { code: '54000' });
  });

  it('writes nothing for staff, an unlinked or waiting user, or another supplier', async () => {
    const id = await approach(SUPPLIER, 6);
    const stranger = randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [stranger]);
    for (const user of [...STAFF, PEOPLE.waiting, PEOPLE.otherOwner, stranger]) {
      await assert.rejects(decline(user, id), { message: 'reason:supplier_unavailable' }, user);
    }
    assert.equal(await current(id), 0);
    await assert.rejects(decline(PEOPLE.owner, theirs), { message: 'reason:supplier_unavailable' });
    // Columns the function never let the caller choose are closed.
    // A supplier cannot pass for staff: the staff insert policy needs an editor of the unit.
    await assert.rejects(
      run(
        PEOPLE.owner,
        `insert into public.approach_responses (approach_id, answer, decline_reason, source,
           received_on) values ($1, 'declined', 'too_short', 'staff', current_date)`,
        [id],
      ),
      DENIED,
    );
    for (const column of ['account_id', 'created_by', 'withdrawn_at']) {
      const { rows } = await db.query<{ ok: boolean }>(
        "select has_column_privilege('authenticated', 'public.approach_responses', $1, 'insert') as ok",
        [column],
      );
      assert.equal(rows[0]?.ok, false, column);
    }
  });

  it('withdraws once, only the own supplier answer, only while open', async () => {
    const id = await approach(SUPPLIER, 7);
    const other = await approach(OTHER_SUPPLIER, 7);
    const own = (await decline(PEOPLE.owner, id)).rows[0]?.id;
    const foreign = (await decline(PEOPLE.otherOwner, other)).rows[0]?.id;
    const withdraw = (user: string, response?: string) =>
      run(
        user,
        'update public.approach_responses set withdrawn_at = now() where id = $1 returning id',
        [response],
      );
    for (const user of [...STAFF, PEOPLE.waiting, PEOPLE.otherOwner]) {
      assert.equal((await withdraw(user, own)).rows.length, 0, user);
    }
    assert.equal((await withdraw(PEOPLE.owner, foreign)).rows.length, 0);
    assert.equal((await withdraw(PEOPLE.owner, own)).rows.length, 1);
    await assert.rejects(withdraw(PEOPLE.owner, own), { message: 'reason:already_decided' });
    const left = await db.query(
      'select 1 from public.approach_responses where id = $1 and withdrawn_at is null',
      [foreign],
    );
    assert.equal(left.rows.length, 1);
    // After the deadline the answer can no longer be withdrawn.
    await db.query(
      'update public.supplier_approaches set respond_by = current_date - 20, approached_on = current_date - 30 where id = $1',
      [other],
    );
    await assert.rejects(withdraw(PEOPLE.otherOwner, foreign), {
      message: 'reason:approach_closed',
    });
  });

  it('allows no update but withdrawn_at, and no un-withdrawing', async () => {
    const id = await approach(SUPPLIER, 8);
    const own = (await decline(PEOPLE.owner, id)).rows[0]?.id;
    for (const column of [
      "note = 'x'",
      "answer = 'offer'",
      'offer_amount = 5',
      "source = 'staff'",
    ]) {
      await assert.rejects(
        run(PEOPLE.owner, `update public.approach_responses set ${column} where id = $1`, [own]),
        /permission denied/u,
        column,
      );
    }
    await assert.rejects(
      run(PEOPLE.owner, 'update public.approach_responses set withdrawn_at = null where id = $1', [
        own,
      ]),
      DENIED,
    );
  });

  it('keeps a sealed offer from every role, through the table and the helper', async () => {
    const id = await approach(SUPPLIER, 9);
    const path = await file(SUPPLIER, id);
    const saved = (await offer(PEOPLE.owner, id, '98765.43', path)).rows[0]?.id ?? '';
    const request = (
      await db.query<{ r: string }>(
        'select request_id as r from public.supplier_approaches where id = $1',
        [id],
      )
    ).rows[0]?.r;
    for (const user of [...STAFF, PEOPLE.otherOwner]) {
      for (const column of ['offer_amount', 'offer_includes_vat', 'note', 'file_path', '*']) {
        await assert.rejects(
          run(user, `select ${column} from public.approach_responses`),
          /permission denied/u,
          `${user} ${column}`,
        );
      }
      await assert.rejects(run(user, 'select private.portal_response_read($1)', [saved]), {
        message: 'reason:supplier_unavailable',
      });
      const shown = await run<{ v: string }>(
        user,
        'select public.request_approaches($1)::text as v',
        [request],
      ).catch(() => null);
      assert.equal(String(shown?.rows[0]?.v).includes('98765'), false);
    }
    for (const user of STAFF) {
      assert.equal((await run(user, 'select id from public.approach_responses')).rows.length, 0);
    }
    // The other supplier sees only its own row, never this one.
    const own = await run<{ approach_id: string }>(
      PEOPLE.otherOwner,
      'select approach_id from public.approach_responses',
    );
    assert.equal(
      own.rows.some((row) => row.approach_id === id),
      false,
    );
    const read = await run<{ v: { offer_amount: number } }>(
      PEOPLE.owner,
      'select private.portal_response_read($1) as v',
      [saved],
    );
    assert.equal(read.rows[0]?.v.offer_amount, 98765.43);
  });

  it('keeps the staff recording path', async () => {
    const id = await approach(SUPPLIER, 10);
    const { rows } = await run<{ v: { source: string } }>(
      USERS.editor,
      'select public.record_approach_answer($1::jsonb) as v',
      [
        JSON.stringify({
          approach_id: id,
          answer: 'declined',
          decline_reason: 'too_short',
          received_on: await day(0),
        }),
      ],
    );
    assert.equal(rows[0]?.v.source, 'staff');
  });

  it('refuses each new function to a caller who is not linked, and the triggers to everyone', async () => {
    const calls: [string, unknown[]][] = [
      ['select private.portal_lock_approach($1)', [mine]],
      ['select private.portal_response_read($1::uuid)', [randomUUID()]],
    ];
    for (const user of [...STAFF, PEOPLE.otherOwner, PEOPLE.waiting]) {
      for (const [sql, args] of calls) await assert.rejects(run(user, sql, args), Error, user);
    }
    const none = await run<{ v: string | null }>(
      USERS.admin,
      'select private.my_approach_supplier($1) as v',
      [mine],
    );
    assert.equal(none.rows[0]?.v, null);
    const own = await run<{ v: string | null }>(
      PEOPLE.owner,
      'select private.my_approach_supplier($1) as v',
      [mine],
    );
    assert.equal(own.rows[0]?.v, SUPPLIER);
    for (const trigger of ['stage_response_write', 'stage_response_update']) {
      await assert.rejects(run(PEOPLE.owner, `select private.${trigger}()`), /permission denied/u);
    }
  });
});
