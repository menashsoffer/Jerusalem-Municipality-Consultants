// Profile decisions, role grants and access change requests written straight to the tables as
// the signed-in user, as the api function does (#341): the policies, column grants and triggers
// carry the rules the old security definer functions kept.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, UNIT_1, UNIT_2, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const REASON = 'עברתי לעבוד באגף אחר';
const DENIED = { code: '42501' };

describe('access written as the user', () => {
  let db: PGlite;
  const run = <T>(user: string, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const rows = async <T>(sql: string, params: unknown[] = []) =>
    (await db.query<T>(sql, params)).rows;

  /** A person with a profile of the given status in UNIT_1 (or the given unit). */
  async function person(status: string, unit = UNIT_1) {
    const id = randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [id]);
    await db.query(
      `insert into public.profiles (user_id, first_name, last_name, email, job_title, unit_id,
        purpose, status, reviewed_at) values ($1, 'x', 'y', $2, 'z', $3, 'testing access', $4,
        case when $4 = 'pending' then null else now() end)`,
      [id, `${id}@example.test`, unit, status],
    );
    return id;
  }
  const grantOf = async (user: string, role: string, unit: string | null) =>
    (
      await rows<{ id: string }>(
        `insert into public.role_grants (user_id, role, unit_id) values ($1, $2, $3) returning id`,
        [user, role, unit],
      )
    )[0]?.id ?? '';
  // Tuple rests keep the helpers at two parameters: (target, role, unit), (target, status, note).
  const grant = (user: string, ...wanted: [target: string, role: string, unit: string | null]) =>
    run(
      user,
      'insert into public.role_grants (user_id, role, unit_id) values ($1, $2, $3) returning id',
      wanted,
    );
  const revoke = (user: string, id: string) =>
    run<{ revoked_at: string }>(
      user,
      'update public.role_grants set revoked_at = now() where id = $1 and revoked_at is null returning *',
      [id],
    );
  const decideProfile = (user: string, ...args: [string, status: string, note: string | null]) =>
    run(
      user,
      `update public.profiles set status = $2, review_note = $3
       where user_id = $1 and status = 'pending' returning user_id`,
      args,
    );
  async function ask(user: string, kind = 'add_role', role: string | null = 'editor') {
    const unit = role === 'admin' || role === 'auditor' ? null : UNIT_1;
    return (
      await rows<{ id: string }>(
        `insert into public.access_change_requests (user_id, kind, role, unit_id, reason)
         values ($1, $2, $3, $4, $5) returning id`,
        [user, kind, role, unit, REASON],
      )
    )[0]?.id;
  }
  const decide = (
    user: string,
    ...args: [string | undefined, status: string, note: string | null]
  ) =>
    run(
      user,
      `update public.access_change_requests set status = $2, decision_note = $3
       where id = $1 and status = 'pending' returning *`,
      args,
    );
  const roles = (user: string) =>
    rows<{ role: string }>(
      'select role from public.role_grants where user_id = $1 and revoked_at is null order by 1',
      [user],
    ).then((found) => found.map((r) => r.role));

  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await db.exec('delete from public.access_change_requests');
  });

  it('lets an admin grant any role and a manager only viewer or editor in their unit', async () => {
    const target = await person('active');
    assert.equal((await grant(USERS.admin, target, 'unit_manager', UNIT_2)).rows.length, 1);
    assert.equal((await grant(USERS.admin, target, 'admin', null)).rows.length, 1);
    assert.equal((await grant(USERS.manager, target, 'viewer', UNIT_1)).rows.length, 1);
    assert.equal((await grant(USERS.manager, target, 'editor', UNIT_1)).rows.length, 1);
    assert.deepEqual(await roles(target), ['admin', 'editor', 'unit_manager', 'viewer']);
  });

  it('refuses a grant outside the caller’s role or unit', async () => {
    const target = await person('active');
    const refused: [string, string, string | null][] = [
      [USERS.manager, 'unit_manager', UNIT_1],
      [USERS.manager, 'viewer', UNIT_2],
      [USERS.manager, 'viewer', null],
      [USERS.editor, 'viewer', UNIT_1],
      [USERS.viewer, 'viewer', UNIT_1],
      [USERS.auditor, 'viewer', UNIT_1],
      [USERS.pending, 'viewer', UNIT_1],
    ];
    for (const [user, role, unit] of refused) {
      await assert.rejects(grant(user, target, role, unit), DENIED, `${user} ${role}`);
    }
    assert.deepEqual(await roles(target), []);
  });

  it('grants only to a user with an active profile, after the authorization check', async () => {
    const waiting = await person('pending');
    await assert.rejects(grant(USERS.admin, waiting, 'viewer', UNIT_1), {
      message: 'reason:no_active_profile',
    });
    await assert.rejects(grant(USERS.editor, waiting, 'viewer', UNIT_1), DENIED);
  });

  it('revokes with the same reach and stamps the time', async () => {
    const [viewer, other, manager] = [await person('active'), await person('active'), USERS.admin];
    const own = await grantOf(viewer, 'viewer', UNIT_1);
    const elsewhere = await grantOf(other, 'viewer', UNIT_2);
    const managerGrant = await grantOf(other, 'unit_manager', UNIT_1);
    assert.equal((await revoke(USERS.manager, own)).rows.length, 1);
    for (const id of [elsewhere, managerGrant]) {
      assert.equal((await revoke(USERS.manager, id)).rows.length, 0);
      assert.equal((await revoke(USERS.editor, id)).rows.length, 0);
    }
    const done = await revoke(manager, elsewhere);
    assert.ok(done.rows[0]?.revoked_at);
    assert.equal((await revoke(manager, elsewhere)).rows.length, 0);
  });

  it('keeps the last admin and the grant columns', async () => {
    await db.query(
      `update public.role_grants set revoked_at = now()
       where role = 'admin' and revoked_at is null and user_id <> $1`,
      [USERS.admin],
    );
    const [admin] = await rows<{ id: string }>(
      `select id from public.role_grants where role = 'admin' and revoked_at is null`,
    );
    const id = admin?.id ?? '';
    await assert.rejects(revoke(USERS.admin, id), { message: 'reason:last_admin' });
    await assert.rejects(
      run(USERS.admin, `update public.role_grants set role = 'viewer' where id = $1`, [id]),
      /permission denied/u,
    );
  });

  it('lets an admin or the unit’s manager decide a waiting profile and stamps it', async () => {
    for (const user of [USERS.admin, USERS.manager]) {
      const waiting = await person('pending');
      const { rows: done } = await decideProfile(user, waiting, 'active', 'בדוק');
      assert.equal(done.length, 1);
      const [saved] = await rows(
        'select status, reviewed_by, reviewed_at is not null as at, review_note from public.profiles where user_id = $1',
        [waiting],
      );
      assert.deepEqual(saved, {
        status: 'active',
        reviewed_by: user,
        at: true,
        review_note: 'בדוק',
      });
    }
  });

  it('hides a profile from everyone else, or once it is decided', async () => {
    const elsewhere = await person('pending', UNIT_2);
    const decided = await person('active');
    for (const user of [USERS.manager, USERS.editor, USERS.viewer, USERS.otherViewer]) {
      assert.equal((await decideProfile(user, elsewhere, 'active', null)).rows.length, 0, user);
    }
    assert.equal((await decideProfile(USERS.admin, decided, 'rejected', 'לא')).rows.length, 0);
  });

  it('refuses a status outside the decision, a note without one and a bad note', async () => {
    const waiting = await person('pending');
    await assert.rejects(decideProfile(USERS.admin, waiting, 'blocked', null), DENIED);
    await assert.rejects(decideProfile(USERS.admin, waiting, 'rejected', ' x '), {
      message: /^invalid:/u,
    });
    await assert.rejects(decideProfile(USERS.admin, waiting, 'rejected', null), {
      code: '23514',
    });
    const active = await person('active');
    await assert.rejects(
      run(USERS.admin, `update public.profiles set status = 'blocked' where user_id = $1`, [
        active,
      ]),
      DENIED,
    );
    await assert.rejects(
      run(waiting, `update public.profiles set status = 'active' where user_id = $1`, [waiting]),
      DENIED,
    );
    await assert.rejects(
      run(waiting, `update public.profiles set review_note = 'בסדר גמור' where user_id = $1`, [
        waiting,
      ]),
      DENIED,
    );
  });

  it('lets a decider approve a request, applying it and stamping the decision', async () => {
    const id = await ask(USERS.viewer);
    const { rows: done } = await decide(USERS.manager, id, 'approved', '  אושר ');
    assert.equal(done.length, 1);
    assert.deepEqual(await roles(USERS.viewer), ['editor', 'viewer']);
    const [saved] = await rows(
      `select status, decided_by, decision_note from public.access_change_requests where id = $1`,
      [id],
    );
    assert.deepEqual(saved, {
      status: 'approved',
      decided_by: USERS.manager,
      decision_note: 'אושר',
    });
    assert.equal((await decide(USERS.admin, id, 'rejected', 'מאוחר')).rows.length, 0);
  });

  it('hides a request the caller may not decide, including their own', async () => {
    const adminRole = await ask(USERS.viewer, 'add_role', 'admin');
    const mine = await ask(USERS.manager);
    const adminMine = await ask(USERS.admin, 'add_role', 'auditor');
    const hidden: [string, string | undefined][] = [
      [USERS.manager, adminRole],
      [USERS.editor, adminRole],
      [USERS.otherViewer, adminRole],
    ];
    for (const [user, id] of hidden) {
      assert.equal((await decide(user, id, 'approved', null)).rows.length, 0, user);
    }
    // Their own request is visible to them (to cancel), so the trigger refuses the decision.
    const own = [
      [USERS.manager, mine],
      [USERS.viewer, adminRole],
      [USERS.admin, adminMine],
    ] as const;
    for (const [user, id] of own) {
      await assert.rejects(decide(user, id, 'approved', null), DENIED, user);
    }
    assert.ok(!(await roles(USERS.viewer)).includes('admin'));
  });

  it('refuses a rejection with a bad or missing note and leaves the request waiting', async () => {
    const id = await ask(USERS.viewer);
    for (const note of [null, ' x ']) {
      await assert.rejects(decide(USERS.manager, id, 'rejected', note), { message: /^invalid:/u });
    }
    await assert.rejects(decide(USERS.manager, id, 'approved', 'x'), { message: /^invalid:/u });
    await assert.rejects(decide(USERS.manager, id, 'cancelled', null), DENIED);
    assert.deepEqual(await rows(`select status from public.access_change_requests`), [
      { status: 'pending' },
    ]);
  });

  it('lets only the author cancel a waiting request', async () => {
    const id = await ask(USERS.viewer);
    // A decider sees the request, so the trigger refuses; anyone else does not see it.
    for (const user of [USERS.manager, USERS.admin]) {
      await assert.rejects(decide(user, id, 'cancelled', null), DENIED, user);
    }
    assert.equal((await decide(USERS.editor, id, 'cancelled', null)).rows.length, 0);
    await assert.rejects(decide(USERS.viewer, id, 'approved', null), DENIED);
    assert.equal((await decide(USERS.viewer, id, 'cancelled', null)).rows.length, 1);
    assert.equal((await decide(USERS.viewer, id, 'cancelled', null)).rows.length, 0);
  });

  it('refuses the apply helper to anyone who may not decide the request', async () => {
    const id = await ask(USERS.viewer, 'add_role', 'admin');
    const before = await roles(USERS.viewer);
    for (const user of [USERS.manager, USERS.editor, USERS.viewer, USERS.otherViewer]) {
      await assert.rejects(run(user, 'select private.apply_change_for_caller($1)', [id]), DENIED);
    }
    assert.deepEqual(await roles(USERS.viewer), before);
    await assert.rejects(
      run(USERS.admin, 'select private.apply_change_for_caller($1)', [randomUUID()]),
      DENIED,
    );
  });

  it('applies a change only through a decision, never by a direct helper call', async () => {
    const id = await ask(USERS.viewer);
    const before = await roles(USERS.viewer);
    // The manager may decide this request, yet a direct call skips the decision and its stamp.
    for (const user of [USERS.manager, USERS.admin]) {
      await assert.rejects(run(user, 'select private.apply_change_for_caller($1)', [id]), DENIED);
    }
    assert.deepEqual(await roles(USERS.viewer), before);
    assert.deepEqual(await rows(`select status from public.access_change_requests`), [
      { status: 'pending' },
    ]);
  });

  it('keeps the stage triggers for the table writes only', async () => {
    for (const name of ['stage_grant_insert', 'stage_grant_revoke', 'stage_profile_decision']) {
      await assert.rejects(run(USERS.admin, `select private.${name}()`), /trigger/u);
    }
    await assert.rejects(run(USERS.admin, 'select private.stage_access_change()'), /trigger/u);
  });
});
