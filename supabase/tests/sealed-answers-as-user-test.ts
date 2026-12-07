// The database keeps a sealed offer hidden from staff when the api function works as the
// signed-in user instead of through security definer functions (issue #308): one view for
// reading answers, deadlines that only move later, staff answers only, and a checked award.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import { OTHER_SUPPLIER, REQUEST, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const SEALED = '70000000-0000-0000-0000-000000000011';
const OPEN = '70000000-0000-0000-0000-000000000012';

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });

describe('sealed offers when staff work as themselves', () => {
  let db: PGlite;
  const run = (user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<Record<string, unknown>>(sql, params));

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
  });
  beforeEach(async () => {
    await db.exec(`
      delete from public.approach_responses;
      update public.engagement_requests set status = 'submitted', awarded_approach_id = null,
        awarded_at = null, awarded_by = null, award_note = null, supplier_id = null;
      delete from public.supplier_approaches;
      insert into public.supplier_approaches (id, request_id, supplier_id, approached_on,
        channel, respond_by) values
        ('${SEALED}', '${REQUEST}', '${SUPPLIER}', '${day(-3)}', 'portal', '${day(3)}'),
        ('${OPEN}', '${REQUEST}', '${OTHER_SUPPLIER}', '${day(-10)}', 'portal', '${day(-1)}');
      insert into public.approach_responses (approach_id, answer, offer_amount,
        offer_includes_vat, note, source, received_on) values
        ('${SEALED}', 'offer', 40000, true, 'הערה', 'staff', '${day(-1)}'),
        ('${OPEN}', 'offer', 45000, false, 'הערה', 'staff', '${day(-2)}');`);
  });
  after(async () => {
    await db.close();
  });

  describe('reading answers', () => {
    const answers = (user: string) =>
      run(
        user,
        `select approach_id, offer_amount::float as amount, offer_includes_vat, note, sealed
        from public.approach_answers order by approach_id`,
      ).then((r) => r.rows);
    const sealed = {
      approach_id: SEALED,
      amount: null,
      offer_includes_vat: null,
      note: null,
      sealed: true,
    };
    const open = {
      approach_id: OPEN,
      amount: 45000,
      offer_includes_vat: false,
      note: 'הערה',
      sealed: false,
    };

    it('hides the amount, VAT and note of an offer before its deadline', async () => {
      for (const user of [USERS.editor, USERS.manager, USERS.admin, USERS.auditor]) {
        assert.deepEqual(await answers(user), [sealed, open], user);
      }
    });

    it('shows nothing to a viewer or another unit, and the table stays closed', async () => {
      assert.deepEqual(await answers(USERS.viewer), []);
      assert.deepEqual(await answers(USERS.otherViewer), []);
      await assert.rejects(run(USERS.editor, 'select * from public.approach_responses'), /denied/);
    });
  });

  describe('moving a deadline', () => {
    const move = (to: string | null) =>
      run(USERS.editor, 'update public.supplier_approaches set respond_by = $1 where id = $2', [
        to,
        SEALED,
      ]);

    it('refuses an earlier deadline or none, which would open the offer early', async () => {
      await assert.rejects(move(day(-1)), /reason:approach_deadline/);
      await assert.rejects(move(null), /reason:approach_deadline/);
    });

    it('takes a later deadline', async () => {
      await move(day(5));
      const { rows } = await db.query(
        'select respond_by::text as d from public.supplier_approaches where id = $1',
        [SEALED],
      );
      assert.deepEqual(rows, [{ d: day(5) }]);
    });
  });

  describe('recording an answer as staff', () => {
    const insert = (user: string, fields: Record<string, unknown>) => {
      const row = {
        approach_id: SEALED,
        answer: 'declined',
        decline_reason: 'no_capacity',
        source: 'staff',
        received_on: day(-1),
        ...fields,
      };
      const names = Object.keys(row);
      return run(
        user,
        `insert into public.approach_responses (${names.join(', ')})
        values (${names.map((_, i) => `$${String(i + 1)}`).join(', ')})`,
        Object.values(row),
      );
    };
    beforeEach(async () => {
      await db.exec(`update public.approach_responses set withdrawn_at = now()
        where approach_id = '${SEALED}'`);
    });

    it('lets an editor of the unit record one', async () => {
      await insert(USERS.editor, {});
      const { rows } = await db.query(
        `select count(*)::int as n from public.approach_responses where withdrawn_at is null`,
      );
      assert.deepEqual(rows, [{ n: 2 }]);
    });

    it('refuses a viewer, a portal answer, a file and a supplier account', async () => {
      await assert.rejects(insert(USERS.viewer, {}), /row-level security/);
      await assert.rejects(insert(USERS.editor, { source: 'portal' }), /row-level security/);
      // The file column is open for a supplier's own offer since #454; the staff policy
      // (file_path is null) still refuses it.
      await assert.rejects(
        insert(USERS.editor, { file_path: 'x/offers/y/z.pdf' }),
        /denied|row-level security/,
      );
      await assert.rejects(insert(USERS.editor, { withdrawn_at: 'now()' }), /denied/);
    });
  });

  describe('awarding', () => {
    const award = (user: string, [approach, supplier]: [string, string], extra = '') =>
      run(
        user,
        `update public.engagement_requests set status = 'awarded', awarded_approach_id = $1,
          supplier_id = $2 ${extra} where id = $3`,
        [approach, supplier, REQUEST],
      );

    it('records who awarded and when, from the database', async () => {
      await award(USERS.editor, [OPEN, OTHER_SUPPLIER]);
      const { rows } = await db.query(
        `select awarded_by as by, awarded_at is not null as at from public.engagement_requests
        where id = $1`,
        [REQUEST],
      );
      assert.deepEqual(rows, [{ by: USERS.editor, at: true }]);
    });

    it('refuses a sealed offer, another supplier, a set awarder and a second award', async () => {
      await assert.rejects(award(USERS.editor, [SEALED, SUPPLIER]), /approach_award_offer/);
      await assert.rejects(award(USERS.editor, [OPEN, SUPPLIER]), /approach_award_offer/);
      await assert.rejects(
        award(USERS.editor, [OPEN, OTHER_SUPPLIER], `, awarded_by = '${USERS.admin}'`),
        /denied/,
      );
      await award(USERS.editor, [OPEN, OTHER_SUPPLIER]);
      await assert.rejects(
        run(USERS.manager, 'update public.engagement_requests set awarded_approach_id = null'),
        /approach_award_offer/,
      );
    });

    it('changes nothing for a viewer', async () => {
      const result = await award(USERS.viewer, [OPEN, OTHER_SUPPLIER]);
      assert.equal(result.affectedRows, 0);
    });
  });
});
