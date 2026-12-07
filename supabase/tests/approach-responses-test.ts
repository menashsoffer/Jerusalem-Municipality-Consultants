// Approaches and answers (supplier-approaches-spec-he.md 7.5): a deadline on each approach,
// an offer sealed until it passes, no late or double answers. The staff side (recording
// approaches, listing, answers by email, moving deadlines, a cancelled request) moved to the
// api route tests: api-approaches-parity-test.ts, -read-parity-test.ts and -answers-test.ts.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  REQUEST,
  SUPPLIER_ACCOUNT_FIXTURE,
} from './supplier-account-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

type Row = Record<string, unknown>;

async function one(db: PGlite, sql: string, params: unknown[] = []): Promise<Row> {
  const { rows } = await db.query<{ v: Row }>(`select ${sql} as v`, params);
  return rows[0]?.v ?? {};
}

const day = (offset: number) => {
  const date = new Date(Date.now() + offset * 86_400_000);
  return date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' });
};

const answer = (db: PGlite, body: Row) =>
  one(db, 'public.portal_answer_approach($1::jsonb)', [JSON.stringify(body)]);

const upload = (db: PGlite, name: string) =>
  db.query("insert into storage.objects (bucket_id, name) values ('supplier-documents', $1)", [
    name,
  ]);

const files = (db: PGlite) =>
  db.query<{ name: string }>("select name from storage.objects where name like '%/offers/%'");

async function approachOf(db: PGlite, supplier: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    'select id from public.supplier_approaches where supplier_id = $1',
    [supplier],
  );
  const [row = { id: '' }] = rows;
  return row.id;
}

describe('approaches and answers', () => {
  let db: PGlite;
  let approach = '';
  let offerFile = '';
  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
    await db.exec(`insert into public.supplier_approaches (request_id, supplier_id,
      approached_on, channel, respond_by) values
      ('${REQUEST}', '${SUPPLIER}', '${day(0)}', 'portal', '${day(7)}'),
      ('${REQUEST}', '${OTHER_SUPPLIER}', '${day(0)}', 'email', null)`);
    approach = await approachOf(db, SUPPLIER);
    offerFile = `${SUPPLIER}/offers/${approach}/offer.pdf`;
  });
  after(async () => {
    await db.close();
  });

  it('keeps the old answer columns closed to staff', async () => {
    await as(db, USERS.editor, () =>
      assert.rejects(
        db.query('update public.supplier_approaches set offer_amount = 1'),
        /permission denied/,
      ),
    );
  });

  it('shows the supplier its approach and nothing about the request', async () => {
    const list = await as(db, PEOPLE.owner, () =>
      one(db, 'public.portal_approaches($1)', [SUPPLIER]),
    );
    const [first = {}] = list as unknown as Row[];
    assert.deepEqual(Object.keys(first).sort(), [
      'answer',
      'approached_on',
      'cancelled',
      'id',
      'needed_by',
      'open',
      'respond_by',
      'result',
      'subject',
      'unit_name',
    ]);
    assert.equal(first.open, true);
    await as(db, PEOPLE.otherOwner, async () => {
      await assert.rejects(
        one(db, 'public.portal_approaches($1)', [SUPPLIER]),
        /supplier_unavailable/,
      );
      await assert.rejects(answer(db, { approach_id: approach }), /supplier_unavailable/);
    });
    const other = await as(db, PEOPLE.otherOwner, () =>
      one(db, 'public.portal_approaches($1)', [OTHER_SUPPLIER]),
    );
    assert.deepEqual(other, [], 'an approach without a deadline is not shown');
  });

  it('takes one offer with its file, and a new one only after a withdrawal', async () => {
    const offer = { approach_id: approach, answer: 'offer', offer_includes_vat: true };
    await as(db, PEOPLE.owner, async () => {
      await assert.rejects(answer(db, { ...offer, offer_amount: '0' }), /approach_amount/);
      await assert.rejects(answer(db, { ...offer, offer_amount: '1.234' }), /approach_amount/);
      await assert.rejects(
        answer(db, { ...offer, offer_amount: '100', offer_includes_vat: 'yes' }),
        /approach_amount/,
      );
      await assert.rejects(
        answer(db, { ...offer, offer_amount: '100', file_path: offerFile }),
        /file_required/,
      );
      await upload(db, offerFile);
      const first = await answer(db, { ...offer, offer_amount: '100', file_path: offerFile });
      await assert.rejects(
        answer(db, { approach_id: approach, answer: 'declined', decline_reason: 'too_short' }),
        /approach_answered/,
      );
      await db.query('select public.portal_withdraw_answer($1)', [first.id]);
      await assert.rejects(
        db.query('select public.portal_withdraw_answer($1)', [first.id]),
        /already_decided/,
      );
      await assert.rejects(
        answer(db, { approach_id: approach, answer: 'declined', decline_reason: 'other' }),
        /reason_required/,
      );
      await answer(db, { ...offer, offer_amount: '120000.50', file_path: offerFile, note: 'x' });
    });
    await as(db, PEOPLE.waiting, () =>
      assert.rejects(answer(db, offer), /supplier_unavailable/, 'a waiting link is no answer'),
    );
  });

  it('keeps the offer file sealed from staff until the deadline', async () => {
    for (const user of [USERS.editor, USERS.admin, USERS.auditor]) {
      const seen = await as(db, user, () => files(db));
      assert.equal(seen.rows.length, 0, `${user} reads a sealed offer file`);
    }
    const direct = await as(db, USERS.admin, () =>
      db.query('select * from public.approach_responses').then(
        () => 'read',
        () => 'refused',
      ),
    );
    assert.equal(direct, 'refused');
  });

  it('opens the offer file once the deadline has passed, and takes no late answer', async () => {
    await db.exec(`update public.supplier_approaches
      set approached_on = current_date - 9, respond_by = current_date - 1
      where id = '${approach}'`);
    await as(db, PEOPLE.owner, () =>
      assert.rejects(answer(db, { approach_id: approach }), /approach_closed/),
    );
    for (const user of [USERS.editor, USERS.auditor]) {
      const seen = await as(db, user, () => files(db));
      assert.equal(seen.rows.length, 1, `${user} reads the opened offer file`);
    }
    const otherUnit = await as(db, USERS.otherViewer, () => files(db));
    assert.equal(otherUnit.rows.length, 0);
  });
});
