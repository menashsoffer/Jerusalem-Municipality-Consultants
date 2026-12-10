// Approaches and answers (supplier-approaches-spec-he.md 7.5): a deadline on each approach,
// an offer sealed until it passes, no late or double answers, and extensions only forward.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { postAsSession } from '../functions/tests/api-support.ts';
import { SUPPLIER, USERS } from './access-fixture.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  REQUEST,
  SUPPLIER_ACCOUNT_FIXTURE,
} from './supplier-account-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

type Row = Record<string, unknown>;

// The routes of /api/portal/approaches, as the user that as() set (they replaced
// portal_approaches, portal_answer_approach and portal_withdraw_answer).
const answer = (db: PGlite, body: Row) =>
  postAsSession(db, { path: '/portal/approaches/answer', body }) as Promise<Row>;
const approaches = (db: PGlite, supplier: string) =>
  postAsSession(db, { path: '/portal/approaches', body: { supplier_id: supplier } });
const withdraw = (db: PGlite, response: unknown) =>
  postAsSession(db, { path: '/portal/approaches/withdraw', body: { response_id: response } });
// A whole answer, so a refusal comes from the rules and not from the shape check.
const DECLINE = { answer: 'declined', decline_reason: 'too_short' };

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
  });
  after(async () => {
    await db.close();
  });

  it('closes the old answer columns to staff', async () => {
    // Recording approaches moved to the api routes (api-approaches-rules-test.ts).
    await db.exec(`insert into public.supplier_approaches (request_id, supplier_id,
      approached_on, channel, respond_by) values
      ('${REQUEST}', '${SUPPLIER}', current_date, 'portal', current_date + 7),
      ('${REQUEST}', '${OTHER_SUPPLIER}', current_date, 'email', null)`);
    await as(db, USERS.editor, () =>
      assert.rejects(
        db.query('update public.supplier_approaches set offer_amount = 1'),
        /permission denied/,
        'the old answer columns are closed',
      ),
    );
    approach = await approachOf(db, SUPPLIER);
    offerFile = `${SUPPLIER}/offers/${approach}/offer.pdf`;
  });

  it('shows the supplier its approach and nothing about the request', async () => {
    const list = await as(db, PEOPLE.owner, () => approaches(db, SUPPLIER));
    const [first = {}] = list as Row[];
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
      await assert.rejects(approaches(db, SUPPLIER), /supplier_unavailable/);
      await assert.rejects(
        answer(db, { approach_id: approach, ...DECLINE }),
        /supplier_unavailable/,
      );
    });
    const other = await as(db, PEOPLE.otherOwner, () => approaches(db, OTHER_SUPPLIER));
    assert.deepEqual(other, [], 'an approach without a deadline is not shown');
  });

  it('takes one offer with its file, and a new one only after a withdrawal', async () => {
    const offer = { approach_id: approach, answer: 'offer', offer_includes_vat: true };
    await as(db, PEOPLE.owner, async () => {
      await assert.rejects(answer(db, { ...offer, offer_amount: '0' }), /approach_amount/);
      await assert.rejects(answer(db, { ...offer, offer_amount: '1.234' }), /approach_amount/);
      // A VAT flag that is no boolean is now refused by the route's shape check.
      await assert.rejects(
        answer(db, { ...offer, offer_amount: '100', offer_includes_vat: 'yes' }),
        /invalid:input/,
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
      await withdraw(db, first.id);
      await assert.rejects(withdraw(db, first.id), /already_decided/);
      await assert.rejects(
        answer(db, { approach_id: approach, answer: 'declined', decline_reason: 'other' }),
        /reason_required/,
      );
      await answer(db, { ...offer, offer_amount: '120000.50', file_path: offerFile, note: 'x' });
    });
    await as(db, PEOPLE.waiting, () =>
      assert.rejects(
        answer(db, { ...offer, offer_amount: '100' }),
        /supplier_unavailable/,
        'a waiting link is no answer',
      ),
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
      assert.rejects(answer(db, { approach_id: approach, ...DECLINE }), /approach_closed/),
    );
    for (const user of [USERS.editor, USERS.auditor]) {
      const seen = await as(db, user, () => files(db));
      assert.equal(seen.rows.length, 1, `${user} reads the opened offer file`);
    }
    const otherUnit = await as(db, USERS.otherViewer, () => files(db));
    assert.equal(otherUnit.rows.length, 0);
  });
});
