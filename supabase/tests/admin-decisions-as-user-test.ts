// Decisions on supplier ID candidates and monthly threshold proposals when the api function
// writes as the signed-in user (#379): only an admin decides, only a pending row, to a final
// status; a rejection keeps a reason; an acceptance or approval points at the row it made.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, companyNumber, SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const NON_ADMINS = ['manager', 'editor', 'viewer', 'otherViewer', 'auditor'] as const;
type Row = Record<string, unknown>;

describe('queue decisions written as the user', () => {
  let db: PGlite;
  let serial = 0;
  const run = (user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<Row>(sql, params));
  /** A write that changed nothing: refused outright (42501) or hidden by the update policy. */
  async function refused(user: string, sql: string, params: unknown[] = []) {
    try {
      assert.equal((await run(user, sql, params)).rows.length, 0);
    } catch (error) {
      assert.equal((error as { code?: string }).code, '42501');
    }
  }
  const one = async (sql: string, id: string) => (await db.query<Row>(sql, [id])).rows[0];

  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  async function candidate() {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.identifier_candidates (supplier_id, scheme, value, source,
        registrar_name, registrar_status, searched_name)
      values ($1, 'company', $2, 'companies_registrar', 'חברה', 'פעילה', 'ספק') returning id`,
      [SUPPLIER, companyNumber(++serial)],
    );
    return rows[0]?.id ?? '';
  }
  const candidateRow = (id: string) =>
    one(
      'select status, decided_by, decided_at, identifier_id from public.identifier_candidates where id = $1',
      id,
    );
  const decide = `update public.identifier_candidates set status = $2, identifier_id = $3
    where id = $1 returning id`;

  /** The identifier the api makes from a candidate, with its registry details, as the caller. */
  async function identifierFor(id: string, user: string = USERS.admin, status = 'פעילה') {
    const { rows: found } = await db.query<Row>(
      'select * from public.identifier_candidates where id = $1',
      [id],
    );
    const c = found[0];
    const { rows } = await run(
      user,
      `insert into public.supplier_identifiers (supplier_id, scheme, value, source,
        registrar_name, registrar_status, checked_at) values ($1, $2, $3, $4, $5, $6, $7)
      returning id`,
      [c?.supplier_id, c?.scheme, c?.value, c?.source, c?.registrar_name, status, c?.found_at],
    );
    return rows[0]?.id;
  }

  it('refuses a candidate decision from every role but an admin', async () => {
    for (const role of NON_ADMINS) {
      const id = await candidate();
      await refused(USERS[role], decide, [id, 'dismissed', null]);
      assert.equal((await candidateRow(id))?.status, 'pending', role);
    }
  });

  it('lets an admin dismiss and stamps who decided and when', async () => {
    const id = await candidate();
    await run(USERS.admin, decide, [id, 'dismissed', null]);
    const row = await candidateRow(id);
    assert.equal(row?.status, 'dismissed');
    assert.equal(row.decided_by, USERS.admin);
    assert.ok(row.decided_at);
  });

  it('lets an admin accept only with the identifier made from the candidate', async () => {
    const id = await candidate();
    await assert.rejects(run(USERS.admin, decide, [id, 'accepted', null]), { code: '42501' });
    const identifier = await identifierFor(id);
    assert.ok(identifier);
    await assert.rejects(run(USERS.admin, decide, [id, 'dismissed', identifier]), {
      code: '42501',
    });
    await run(USERS.admin, decide, [id, 'accepted', identifier]);
    assert.equal((await candidateRow(id))?.identifier_id, identifier);
  });

  it('refuses a candidate that is decided already, and other columns', async () => {
    const id = await candidate();
    await run(USERS.admin, decide, [id, 'dismissed', null]);
    await refused(USERS.admin, decide, [id, 'accepted', null]);
    const pending = await candidate();
    await assert.rejects(
      run(USERS.admin, `update public.identifier_candidates set value = '1' where id = $1`, [
        pending,
      ]),
      { code: '42501' },
    );
  });

  it('takes registry details only from a pending candidate, and only for an admin', async () => {
    const id = await candidate();
    await assert.rejects(identifierFor(id, USERS.admin, 'מחוק'), { code: '42501' });
    await assert.rejects(identifierFor(id, USERS.editor), { code: '42501' });
    assert.ok(await identifierFor(id));
    const none = await candidate();
    await db.query(`update public.identifier_candidates set status = 'dismissed' where id = $1`, [
      none,
    ]);
    await assert.rejects(identifierFor(none), { code: '42501' });
  });

  it('gives 23505 for a number that belongs to another supplier', async () => {
    const id = await candidate();
    await identifierFor(id);
    await assert.rejects(identifierFor(id), { code: '23505' });
    assert.equal((await candidateRow(id))?.status, 'pending');
  });

  async function proposal() {
    const month = serial++;
    const year = String(2040 + Math.floor(month / 12));
    const from = `${year}-${String((month % 12) + 1).padStart(2, '0')}-16`;
    const { rows } = await db.query<{ id: string }>(
      `insert into public.threshold_proposals (valid_from, index_value, no_tender_max, zuta4_max,
        zuta6_max, source) values ($1, 100, 1000, 2000, 3000, 'מדד') returning id`,
      [from],
    );
    return rows[0]?.id ?? '';
  }
  const proposalRow = (id: string) =>
    one(
      `select status, decided_by, decided_at, decision_note, threshold_id
      from public.threshold_proposals where id = $1`,
      id,
    );
  /** The caller adds the threshold of a proposal (the proposal itself is read as the owner). */
  async function thresholdFor(user: string, id: string, odd?: 'official' | 'same_day') {
    const { rows } = await db.query<{ valid_from: string; month_end: string }>(
      `select valid_from::text, (valid_from + interval '1 month' - interval '1 day')::date::text
        as month_end from public.threshold_proposals where id = $1`,
      [id],
    );
    const from = rows[0]?.valid_from;
    return run(
      user,
      `insert into public.thresholds (valid_from, valid_until, no_tender_max, zuta4_max, zuta6_max,
        index_value, source, is_official) values ($1, $2, 1000, 2000, 3000, 100, 'מדד', $3)
      returning id`,
      [from, odd === 'same_day' ? from : rows[0]?.month_end, odd === 'official'],
    );
  }
  const decideProposal = `update public.threshold_proposals set status = $2, threshold_id = $3,
    decision_note = $4 where id = $1 returning id`;

  it('lets only an admin add the threshold of a pending proposal', async () => {
    const id = await proposal();
    for (const role of [...NON_ADMINS, 'viewer'] as const) {
      await assert.rejects(thresholdFor(USERS[role], id), { code: '42501' }, role);
    }
    await assert.rejects(thresholdFor(USERS.admin, id, 'official'), { code: '42501' });
    await assert.rejects(thresholdFor(USERS.admin, id, 'same_day'), { code: '42501' });
    assert.equal((await thresholdFor(USERS.admin, id)).rows.length, 1);
    // The threshold must match a pending proposal: this one is no longer needed once added,
    // and a row for a month with no proposal is refused.
    await db.exec(`update public.threshold_proposals set status = 'rejected',
      decided_at = now(), decision_note = 'לא נדרש' where id = '${id}'`);
    await assert.rejects(thresholdFor(USERS.admin, id), { code: '42501' });
  });

  it('refuses a proposal decision from every role but an admin', async () => {
    for (const role of NON_ADMINS) {
      const id = await proposal();
      await refused(USERS[role], decideProposal, [id, 'rejected', null, 'סיבה טובה']);
      assert.equal((await proposalRow(id))?.status, 'pending', role);
    }
  });

  it('needs a reason to reject, and keeps the trimmed one', async () => {
    const id = await proposal();
    for (const note of [null, '', 'x']) {
      await assert.rejects(run(USERS.admin, decideProposal, [id, 'rejected', null, note]), {
        code: '22023',
      });
    }
    await run(USERS.admin, decideProposal, [id, 'rejected', null, '  סיבה טובה  ']);
    const row = await proposalRow(id);
    assert.equal(row?.decision_note, 'סיבה טובה');
    assert.equal(row.decided_by, USERS.admin);
    assert.ok(row.decided_at);
  });

  it('approves only with its threshold, and refuses a decided proposal', async () => {
    const id = await proposal();
    await assert.rejects(run(USERS.admin, decideProposal, [id, 'approved', null, null]), {
      code: '42501',
    });
    const threshold = (await thresholdFor(USERS.admin, id)).rows[0]?.id;
    await assert.rejects(run(USERS.admin, decideProposal, [id, 'rejected', threshold, 'סיבה']), {
      code: '42501',
    });
    await run(USERS.admin, decideProposal, [id, 'approved', threshold, null]);
    const row = await proposalRow(id);
    assert.ok(row);
    assert.equal(row.threshold_id, threshold);
    assert.equal(row.decision_note, null);
    await refused(USERS.admin, decideProposal, [id, 'rejected', null, 'סיבה טובה']);
  });
});
