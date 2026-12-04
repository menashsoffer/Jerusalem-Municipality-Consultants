// Decisions on category requests when the api function writes as the signed-in user (#379):
// only an admin decides, only a pending request, to approved, rejected or linked; a rejection
// keeps a reason of two characters; a link points at an active category; an approval at the
// category made from the request.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const ACTIVE = '40000000-0000-0000-0000-0000000000e1';
const INACTIVE = '40000000-0000-0000-0000-0000000000e2';
const MISSING = '40000000-0000-0000-0000-0000000000ff';
const NON_ADMINS = ['manager', 'editor', 'viewer', 'otherViewer', 'auditor'] as const;
type Row = Record<string, unknown>;

interface Choice {
  readonly status: string;
  readonly note: string | null;
  readonly category?: string | undefined;
}

describe('category request decisions written as the user', () => {
  let db: PGlite;
  let serial = 0;
  const run = (user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<Row>(sql, params));

  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
    await db.exec(`insert into public.categories (id, name, description, active) values
      ('${ACTIVE}', 'קטגוריה פעילה', 'תיאור', true),
      ('${INACTIVE}', 'קטגוריה לא פעילה', 'תיאור', false)`);
  });
  after(async () => {
    await db.close();
  });

  async function request() {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.category_requests (proposed_name, description)
      values ($1, 'בקשת קטגוריה לדוגמה') returning id`,
      [`תחום חדש ${String(++serial)}`],
    );
    return rows[0]?.id ?? '';
  }
  async function state(id: string) {
    const { rows } = await db.query<Row>(
      `select status, decided_by, decided_at, decision_note, resolved_category_id
      from public.category_requests where id = $1`,
      [id],
    );
    return rows[0];
  }
  const decide = `update public.category_requests set status = $2, decision_note = $3,
    resolved_category_id = $4 where id = $1 returning id`;
  const decideAs = (user: string, id: string, choice: Choice) =>
    run(user, decide, [id, choice.status, choice.note, choice.category ?? null]);
  const linked = (category?: string): Choice => ({ status: 'linked', note: 'כבר קיים', category });
  const rejected = (note: string | null): Choice => ({ status: 'rejected', note });

  it('refuses every role but an admin and leaves the request pending', async () => {
    for (const role of NON_ADMINS) {
      const id = await request();
      try {
        assert.equal((await decideAs(USERS[role], id, linked(ACTIVE))).rows.length, 0);
      } catch (error) {
        assert.equal((error as { code?: string }).code, '42501', role);
      }
      assert.equal((await state(id))?.status, 'pending', role);
    }
  });

  it('lets an admin link to an active category and stamps who decided and when', async () => {
    const id = await request();
    await decideAs(USERS.admin, id, linked(ACTIVE));
    const row = await state(id);
    assert.equal(row?.status, 'linked');
    assert.equal(row.resolved_category_id, ACTIVE);
    assert.equal(row.decided_by, USERS.admin);
    assert.ok(row.decided_at);
  });

  it('refuses a link to an inactive, missing or no category', async () => {
    const id = await request();
    for (const category of [INACTIVE, MISSING, undefined]) {
      await assert.rejects(decideAs(USERS.admin, id, linked(category)), { code: '22023' });
    }
    assert.equal((await state(id))?.status, 'pending');
  });

  it('refuses a rejection without a reason of two characters', async () => {
    const id = await request();
    for (const note of [null, '', ' x ']) {
      await assert.rejects(decideAs(USERS.admin, id, rejected(note)), { code: '22023' });
    }
    await decideAs(USERS.admin, id, rejected('סיבה טובה'));
    assert.equal((await state(id))?.status, 'rejected');
    const other = await request();
    await assert.rejects(
      decideAs(USERS.admin, other, { ...rejected('סיבה טובה'), category: ACTIVE }),
      {
        code: '22023',
      },
    );
  });

  it('approves only with the category made from the request', async () => {
    const id = await request();
    const approved = { status: 'approved', note: 'נדרש' };
    await assert.rejects(decideAs(USERS.admin, id, { ...approved, category: ACTIVE }), {
      code: '22023',
    });
    const made = await run(
      USERS.admin,
      `insert into public.categories (name, description, parent_id)
      select proposed_name, description, parent_id from public.category_requests
      where id = $1 returning id`,
      [id],
    );
    await decideAs(USERS.admin, id, { ...approved, category: made.rows[0]?.id as string });
    assert.equal((await state(id))?.status, 'approved');
  });

  it('refuses a request that is decided already, and a status that is not a decision', async () => {
    const id = await request();
    await decideAs(USERS.admin, id, rejected('סיבה טובה'));
    const again = await decideAs(USERS.admin, id, linked(ACTIVE));
    assert.equal(again.rows.length, 0);
    const other = await request();
    await assert.rejects(decideAs(USERS.admin, other, { status: 'pending', note: null }), {
      code: '42501',
    });
    assert.equal((await state(other))?.status, 'pending');
  });
});
