// The supplier's approaches read through the helper the api function calls (#453), as the
// signed-in user: only people linked to the supplier may call it, and a sealed offer is never
// seen by staff, through the helper or through the closed table.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, UNIT_1, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { OTHER_SUPPLIER, PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';

const DENIED = { code: '42501' };
const READ = 'select private.portal_approaches_read($1::uuid) as v';

interface Answered {
  answer: { offer_amount?: number } | null;
}

describe('portal approaches read as the user', () => {
  let db: PGlite;
  let approach = '';
  const run = <T>(user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const day = async (offset: number) => {
    const { rows } = await db.query<{ d: string }>(
      "select ((now() at time zone 'Asia/Jerusalem')::date + $1::int)::text as d",
      [offset],
    );
    return rows[0]?.d ?? '';
  };

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
    const request = randomUUID();
    await db.query(
      `insert into public.engagement_requests (id, unit_id, subject, subject_key,
         estimated_value, value_includes_vat) values ($1, $2, 'שני', 'consulting', 1000, true)`,
      [request, UNIT_1],
    );
    const { rows } = await db.query<{ id: string }>(
      `insert into public.supplier_approaches (request_id, supplier_id, approached_on, channel,
         respond_by) values ($1, $2, current_date - 10, 'portal', $3) returning id`,
      [request, SUPPLIER, await day(3)],
    );
    approach = rows[0]?.id ?? '';
    await db.query(
      `insert into public.supplier_approaches (request_id, supplier_id, approached_on, channel,
         respond_by) values ($1, $2, current_date - 10, 'portal', $3)`,
      [request, OTHER_SUPPLIER, await day(3)],
    );
    await db.query(
      `insert into public.approach_responses (approach_id, answer, offer_amount,
         offer_includes_vat, note, source) values ($1, 'offer', 123456.5, true, 'secret', 'portal')`,
      [approach],
    );
  });
  after(async () => {
    await db.close();
  });

  it('gives a linked person their own rows, with their own sealed answer', async () => {
    const { rows } = await run<{ v: Answered[] }>(PEOPLE.owner, READ, [SUPPLIER]);
    const list = rows[0]?.v ?? [];
    assert.equal(list.length, 1);
    assert.equal(list[0]?.answer?.offer_amount, 123456.5);
    const other = await run<{ v: unknown[] }>(PEOPLE.otherOwner, READ, [OTHER_SUPPLIER]);
    assert.equal(other.rows[0]?.v.length, 1);
  });

  it('refuses the helper to staff, another supplier and an unlinked user', async () => {
    const stranger = randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [stranger]);
    const people = [...Object.values(USERS), PEOPLE.otherOwner, PEOPLE.waiting, stranger];
    for (const user of people) {
      await assert.rejects(run(user, READ, [SUPPLIER]), /supplier_unavailable/u, user);
    }
  });

  it('shows no sealed offer to staff, through the helper or the table', async () => {
    for (const user of [USERS.admin, USERS.editor, USERS.viewer, USERS.manager, USERS.auditor]) {
      await assert.rejects(run(user, READ, [SUPPLIER]), /supplier_unavailable/u);
      await assert.rejects(
        run(
          user,
          'select offer_amount, offer_includes_vat, note, file_path from public.approach_responses',
        ),
        /permission denied/u,
        user,
      );
    }
    await assert.rejects(
      run(PEOPLE.owner, 'select offer_amount from public.approach_responses'),
      DENIED,
    );
  });

  it('keeps the supplier answer visible after the deadline', async () => {
    await db.query('update public.supplier_approaches set respond_by = $2 where id = $1', [
      approach,
      await day(-1),
    ]);
    const { rows } = await run<{ v: (Answered & { open: boolean })[] }>(PEOPLE.owner, READ, [
      SUPPLIER,
    ]);
    const list = rows[0]?.v ?? [];
    assert.deepEqual(
      list.map((a) => [a.open, a.answer?.offer_amount]),
      [[false, 123456.5]],
    );
  });
});
