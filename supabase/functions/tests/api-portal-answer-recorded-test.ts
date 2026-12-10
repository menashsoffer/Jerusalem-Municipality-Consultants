import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1, USERS } from '../../tests/access-fixture.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  SUPPLIER_ACCOUNT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { parity, recorded, type Outcome } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay, steadyIds } from './golden-support.ts';

const newId = steadyIds('4a000000');
replayDay('api-portal-answer');

// portal_answer_approach and portal_withdraw_answer against POST /api/portal/approaches/answer
// and /withdraw, for every role and two suppliers. Deleted with the old functions after the
// site switch.

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const ROLES = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };
const TABLES = [
  `select approach_id, answer, offer_amount, offer_includes_vat, decline_reason, note,
    file_path, source, account_id is not null as linked, withdrawn_at is not null as withdrawn
   from public.approach_responses`,
];

type Answer = Record<string, unknown>;

// The id and the time of a saved answer differ between runs.
const same = (answer: unknown) =>
  typeof answer === 'object' && answer !== null
    ? { ...answer, id: 'x', created_at: 'x', withdrawn_at: undefined }
    : answer;
const masked = (o: Outcome) => ({ ...o, answer: same(o.answer) });

describe('portal answer routes answer as the SQL functions did', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    p = recorded('api-portal-answer', parity(h, TABLES, '/portal/approaches'));
  });
  after(async () => {
    await h.close();
  });

  async function approach(supplier: string, offset = 5, status = 'draft') {
    const request = newId();
    await h.pg.query(
      `insert into public.engagement_requests (id, unit_id, subject, subject_key,
         estimated_value, value_includes_vat, status) values ($1, $2, 'ייעוץ', 'consulting',
         1000, true, $3)`,
      [request, UNIT_1, status],
    );
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_approaches (id, request_id, supplier_id, approached_on,
         channel, respond_by) values ($4, $1, $2, current_date - 30, 'portal',
         current_date + $3::int) returning id`,
      [request, supplier, offset, newId()],
    );
    return rows[0]?.id ?? '';
  }
  async function file(supplier: string, id: string, name = 'offer.pdf') {
    const path = `${supplier}/offers/${id}/${name}`;
    await h.pg.query(
      "insert into storage.objects (bucket_id, name) values ('supplier-documents', $1)",
      [path],
    );
    return path;
  }
  async function saved(id: string, supplier = SUPPLIER) {
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.approach_responses (approach_id, answer, decline_reason, source,
         account_id) values ($1, 'declined', 'no_capacity', 'portal',
         (select a.id from public.supplier_accounts a where a.supplier_id = $2 and a.role = 'owner'
          and a.status = 'active')) returning id`,
      [id, supplier],
    );
    return rows[0]?.id ?? '';
  }
  const oldAnswer = (user: string, body: Answer) =>
    p.old(user, 'select public.portal_answer_approach($1::jsonb) as v', [JSON.stringify(body)]);
  async function compare(name: string, user: string, body: Answer) {
    const before = await oldAnswer(user, body);
    const after = await p.route(user, '/answer', body);
    assert.deepEqual(masked(after), masked(before), name);
    return after;
  }

  it('saves an offer and a decline the same, and one answer at a time', async () => {
    const id = await approach(SUPPLIER);
    const path = await file(SUPPLIER, id);
    const offer = { approach_id: id, answer: 'offer', offer_amount: 1500.5, file_path: path };
    const made = await compare('offer', PEOPLE.owner, {
      ...offer,
      offer_includes_vat: true,
      note: ' הערה ',
    });
    assert.equal((made.answer as Answer).offer_amount, 1500.5);
    assert.equal((made.answer as Answer).note, 'הערה');
    await compare('duplicate', PEOPLE.owner, { ...offer, offer_includes_vat: false });
    assert.equal(
      (await p.route(PEOPLE.owner, '/answer', { approach_id: id, answer: 'declined' })).answer,
      'reason:approach_answered',
    );
    const other = await approach(SUPPLIER);
    const done = await compare('decline', PEOPLE.owner, {
      approach_id: other,
      answer: 'declined',
      decline_reason: 'other',
      note: 'לא רלוונטי',
    });
    assert.equal((done.answer as Answer).source, 'portal');
    // A decline ignores an amount, as the old function did.
    await compare('decline with amount', PEOPLE.owner, {
      approach_id: await approach(SUPPLIER),
      answer: 'declined',
      decline_reason: 'too_short',
      offer_amount: 12,
    });
  });

  it('refuses a bad offer or decline with the same reason', async () => {
    const id = await approach(SUPPLIER);
    const path = await file(SUPPLIER, id);
    const foreign = await file(OTHER_SUPPLIER, id, 'x.pdf');
    const ok = { approach_id: id, answer: 'offer', offer_includes_vat: true, file_path: path };
    const cases: [string, Answer][] = [
      ['no amount', { ...ok }],
      ['negative', { ...ok, offer_amount: -1 }],
      ['zero', { ...ok, offer_amount: 0 }],
      ['three decimals', { ...ok, offer_amount: '12.345' }],
      ['too big', { ...ok, offer_amount: 1_000_000_000 }],
      ['huge', { ...ok, offer_amount: 1e21 }],
      ['no vat flag', { approach_id: id, answer: 'offer', offer_amount: 5, file_path: path }],
      ['no file', { ...ok, offer_amount: 5, file_path: null }],
      ['foreign file', { ...ok, offer_amount: 5, file_path: foreign }],
      ['missing file', { ...ok, offer_amount: 5, file_path: `${SUPPLIER}/offers/${id}/no.pdf` }],
      ['other without note', { approach_id: id, answer: 'declined', decline_reason: 'other' }],
      ['unknown reason', { approach_id: id, answer: 'declined', decline_reason: 'nope' }],
      ['no reason', { approach_id: id, answer: 'declined' }],
      ['unknown approach', { ...ok, approach_id: MISSING, offer_amount: 5 }],
    ];
    for (const [name, body] of cases) await compare(name, PEOPLE.owner, body);
    assert.equal(
      (await p.route(PEOPLE.owner, '/answer', { ...ok, offer_amount: -1 })).answer,
      'reason:approach_amount',
    );
  });

  it('refuses a closed approach, a closed request and a missing deadline', async () => {
    const past = await approach(SUPPLIER, -1);
    const cancelled = await approach(SUPPLIER, 5, 'cancelled');
    const none = await approach(SUPPLIER, 5);
    await h.pg.query('update public.supplier_approaches set respond_by = null where id = $1', [
      none,
    ]);
    for (const id of [past, cancelled, none]) {
      await compare(id, PEOPLE.owner, {
        approach_id: id,
        answer: 'declined',
        decline_reason: 'too_short',
      });
    }
    assert.equal(
      (
        await p.route(PEOPLE.owner, '/answer', {
          approach_id: past,
          answer: 'declined',
          decline_reason: 'too_short',
        })
      ).answer,
      'reason:approach_closed',
    );
  });

  it('writes nothing for any role but a linked person of the supplier', async () => {
    const mine = await approach(SUPPLIER);
    const theirs = await approach(OTHER_SUPPLIER);
    const body = (id: string) => ({
      approach_id: id,
      answer: 'declined',
      decline_reason: 'too_short',
    });
    for (const [role, user] of Object.entries(ROLES)) {
      if (user === PEOPLE.owner || user === PEOPLE.otherOwner) continue;
      for (const id of [mine, theirs]) {
        const after = await compare(`${role} ${id}`, user, body(id));
        assert.equal(after.answer, 'reason:supplier_unavailable', role);
      }
    }
    // Nobody wrote a thing, and each supplier reaches only its own approach.
    assert.equal(
      (await compare('owner on other', PEOPLE.owner, body(theirs))).answer,
      'reason:supplier_unavailable',
    );
    assert.equal(
      (await compare('other on mine', PEOPLE.otherOwner, body(mine))).answer,
      'reason:supplier_unavailable',
    );
    const { rows } = await h.pg.query(
      'select 1 from public.approach_responses where approach_id in ($1, $2)',
      [mine, theirs],
    );
    assert.equal(rows.length, 0);
    assert.equal(
      (await compare('own', PEOPLE.otherOwner, body(theirs))).answer !== undefined,
      true,
    );
  });

  it('stops the 31st answer of a day', async () => {
    const user = newId();
    await h.pg.query('insert into auth.users (id) values ($1)', [user]);
    await h.pg.query(
      `insert into public.supplier_accounts (user_id, supplier_id, role, status, method, decided_at)
       values ($1, $2, 'member', 'active', 'invite', now())`,
      [user, SUPPLIER],
    );
    for (let i = 0; i < 30; i++) {
      const id = await approach(SUPPLIER);
      await p.route(user, '/answer', {
        approach_id: id,
        answer: 'declined',
        decline_reason: 'too_short',
      });
    }
    const id = await approach(SUPPLIER);
    const body = { approach_id: id, answer: 'declined', decline_reason: 'too_short' };
    const before = await oldAnswer(user, body);
    const after = await p.route(user, '/answer', body);
    assert.deepEqual(after, before);
    assert.equal(after.answer, 'reason:too_many_attempts');
  });

  // A void function answers an empty text, a route 204.
  const old = async (user: string, target: string) => {
    const result = await p.old(user, 'select public.portal_withdraw_answer($1::uuid) as v', [
      target,
    ]);
    return result.answer === '' ? { ...result, answer: 'ok' } : result;
  };
  async function answers() {
    const id = await approach(SUPPLIER, 6);
    const response = await saved(id);
    const other = await saved(await approach(OTHER_SUPPLIER, 6), OTHER_SUPPLIER);
    const staff = await h.pg.query<{ id: string }>(
      `insert into public.approach_responses (approach_id, answer, decline_reason, source, received_on)
       values ($1, 'declined', 'too_short', 'staff', current_date) returning id`,
      [await approach(SUPPLIER, 6)],
    );
    return { id, response, other, staff: staff.rows[0]?.id ?? '' };
  }

  it('refuses a withdraw the same for every role and the other supplier', async () => {
    const { response, other, staff } = await answers();
    const mineOnly = new Map<string, string[]>([
      [PEOPLE.owner, [other, MISSING, staff]],
      [PEOPLE.otherOwner, [response, MISSING, staff]],
    ]);
    for (const [role, user] of Object.entries(ROLES)) {
      for (const target of mineOnly.get(user) ?? [response, other, MISSING, staff]) {
        const before = await old(user, target);
        const after = await p.route(user, '/withdraw', { response_id: target });
        assert.deepEqual(after, before, `${role} ${target}`);
        assert.equal(after.answer, 'reason:supplier_unavailable');
      }
    }
  });

  it('withdraws an own answer once, and the supplier can answer again', async () => {
    const { id, response, other } = await answers();
    const before = await old(PEOPLE.owner, response);
    const after = await p.route(PEOPLE.owner, '/withdraw', { response_id: response });
    assert.deepEqual(after, before);
    assert.equal(after.answer, 'ok');
    const { rows } = await h.pg.query<{ withdrawn_at: string | null }>(
      'select withdrawn_at from public.approach_responses where id = $1',
      [response],
    );
    assert.notEqual(rows[0]?.withdrawn_at, null);
    const again = await p.route(PEOPLE.owner, '/withdraw', { response_id: response });
    assert.deepEqual(again, await old(PEOPLE.owner, response));
    assert.equal(again.answer, 'reason:already_decided');
    // The other supplier's answer is untouched, and the supplier can answer again.
    const { rows: theirs } = await h.pg.query(
      'select 1 from public.approach_responses where id = $1 and withdrawn_at is null',
      [other],
    );
    assert.equal(theirs.length, 1);
    await compare('answer again', PEOPLE.owner, {
      approach_id: id,
      answer: 'declined',
      decline_reason: 'too_short',
    });
  });

  it('refuses a withdraw once the approach is closed', async () => {
    const id = await approach(SUPPLIER, 6);
    const response = await saved(id);
    await h.pg.query(
      'update public.supplier_approaches set respond_by = current_date - 1, approached_on = current_date - 40 where id = $1',
      [id],
    );
    const before = await p.old(
      PEOPLE.owner,
      'select public.portal_withdraw_answer($1::uuid) as v',
      [response],
    );
    const after = await p.route(PEOPLE.owner, '/withdraw', { response_id: response });
    assert.deepEqual(after, before);
    assert.equal(after.answer, 'reason:approach_closed');
  });

  it('keeps a sealed offer from staff through the route and the staff read', async () => {
    const id = await approach(SUPPLIER);
    const path = await file(SUPPLIER, id);
    await p.route(PEOPLE.owner, '/answer', {
      approach_id: id,
      answer: 'offer',
      offer_amount: 424242,
      offer_includes_vat: true,
      note: 'סודי',
      file_path: path,
    });
    const { rows } = await h.pg.query<{ r: string }>(
      'select request_id as r from public.supplier_approaches where id = $1',
      [id],
    );
    for (const staff of [USERS.admin, USERS.editor, USERS.manager, USERS.viewer, USERS.auditor]) {
      const init = { method: 'POST', body: JSON.stringify({ request: rows[0]?.r }) };
      const shown = await (await h.request('/approaches/list', await h.token(staff), init)).text();
      assert.equal(shown.includes('424242'), false, staff);
      assert.equal(shown.includes('סודי'), false, staff);
      const refused = await p.route(staff, '/answer', {
        approach_id: id,
        answer: 'declined',
        decline_reason: 'too_short',
      });
      assert.equal(JSON.stringify(refused.answer).includes('424242'), false, staff);
    }
  });
});
