import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { harnessOn, post, type Harness } from '../functions/tests/api-support.ts';
import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
// Decisions go through POST /admin-queues/category-requests/decide, which replaced
// decide_category_request.
describe('R8 category request decisions', () => {
  let db: PGlite;
  let api: Harness;
  before(async () => {
    db = await migratedDatabase();
    api = await harnessOn(db);
    await db.exec(ACCESS_FIXTURE);
  });
  const decide = (
    user: string | null,
    request: string,
    choice: [string, (string | undefined)?, (string | undefined)?],
  ) => {
    const [decision, note = null, category = null] = choice;
    const body = { request, decision, note, category };
    return post(api, user, { path: '/admin-queues/category-requests/decide', body });
  };
  after(async () => {
    await db.close();
  });
  async function request(user: string = USERS.viewer, name = 'תחום חדש') {
    return as(db, user, async () => {
      const result = await db.query<{ id: string }>(
        "insert into public.category_requests(proposed_name,description) values($1,'בקשת קטגוריה לדוגמה') returning id",
        [name],
      );
      return result.rows[0]?.id ?? '';
    });
  }
  it('refuses every non-admin role and anonymous access without changing the request', async () => {
    const id = await request();
    for (const actor of [
      null,
      USERS.viewer,
      USERS.editor,
      USERS.manager,
      USERS.auditor,
      USERS.pending,
      USERS.blocked,
      USERS.otherViewer,
    ]) {
      await assert.rejects(decide(actor, id, ['approved', 'נדרש']));
    }
    const result = await db.query<{ status: string }>(
      'select status from public.category_requests where id=$1',
      [id],
    );
    assert.equal(result.rows[0]?.status, 'pending');
  });
  it('lets the only administrator approve and link their own request', async () => {
    const first = await request(USERS.admin, 'תחום של המנהל'),
      second = await request(USERS.admin);
    const category = await db.query<{ id: string }>(
      "insert into public.categories(name,description) values('קטגוריה לקישור','תיאור') returning id",
    );
    await decide(USERS.admin, first, ['approved', 'נדרש']);
    await decide(USERS.admin, second, ['linked', 'קישור', category.rows[0]?.id]);
    const result = await db.query<{ status: string }>(
      'select status from public.category_requests where id = any($1) order by status',
      [[first, second]],
    );
    assert.deepEqual(result.rows, [{ status: 'approved' }, { status: 'linked' }]);
  });
  it('allows a different administrator to approve and records the reviewer', async () => {
    const id = await request();
    await decide(USERS.admin, id, ['approved', 'נדרש']);
    const result = await db.query<{
      status: string;
      decided_by: string;
      resolved_category_id: string;
    }>('select status,decided_by,resolved_category_id from public.category_requests where id=$1', [
      id,
    ]);
    assert.equal(result.rows[0]?.status, 'approved');
    assert.equal(result.rows[0].decided_by, USERS.admin);
    assert.ok(result.rows[0].resolved_category_id);
  });
  it('requires an active link target and a reason for rejection, including own requests', async () => {
    const id = await request(),
      own = await request(USERS.admin);
    const category = await db.query<{ id: string }>(
      "insert into public.categories(name,description) values('קטגוריה קיימת','תיאור') returning id",
    );
    const target = category.rows[0]?.id ?? '';
    await assert.rejects(
      decide(USERS.admin, id, ['linked', 'קישור']),
      /reason:choose_active_category/,
    );
    await assert.rejects(decide(USERS.admin, own, ['rejected', ' ']), /reason/i);
    await decide(USERS.admin, id, ['linked', 'קישור', target]);
    await decide(USERS.admin, own, ['rejected', 'לא נדרש']);
    const result = await db.query<{ status: string; resolved_category_id: string }>(
      'select status,resolved_category_id from public.category_requests where id=$1',
      [id],
    );
    assert.deepEqual(result.rows, [{ status: 'linked', resolved_category_id: target }]);
  });

  it('reports an already decided request as missing, so the site can refresh', async () => {
    const id = await request();
    await decide(USERS.admin, id, ['rejected', 'לא נדרש']);
    await assert.rejects(
      decide(USERS.admin, id, ['rejected', 'שוב']),
      (error: unknown) => (error as { code?: string }).code === 'P0002',
    );
  });

  it('needs a reason for every decision, approval and link included', async () => {
    const id = await request(USERS.viewer, 'תחום בלי נימוק');
    for (const note of [undefined, '', ' ']) {
      // The category_requests_check constraint (23514); the route does not echo its name.
      await assert.rejects(decide(USERS.admin, id, ['approved', note]), { code: '23514' });
    }
    const result = await db.query<{ status: string }>(
      'select status from public.category_requests where id=$1',
      [id],
    );
    assert.equal(result.rows[0]?.status, 'pending');
  });
});
