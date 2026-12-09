// registry_reviews and registry_review as private functions, and the validity rules on
// registry_versions, for the api function (#342): the role check is inside the functions, and a
// direct update meets the policy and the trigger.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS, VERSION } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const REVIEWS = 'private.registry_reviews()';
const REVIEW = `private.registry_review('${VERSION}')`;
const DENIED = { code: '42501' };

describe('registry verification as the user', () => {
  let db: PGlite;
  const run = (user: string, sql: string) => as(db, user, () => db.query(sql));
  const update = (user: string, set: string) =>
    run(user, `update public.registry_versions set ${set} where id = '${VERSION}' returning id`);
  const validity = async () =>
    (
      await db.query<{ v: string | null }>(
        `select valid_until::text as v from public.registry_versions where id = '${VERSION}'`,
      )
    ).rows[0]?.v;

  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
    await db.exec(`update public.registry_versions set valid_from = '2026-01-01'
      where id = '${VERSION}'`);
  });
  after(async () => {
    await db.close();
  });

  it('refuses anon and lets authenticated execute', async () => {
    for (const call of [REVIEWS, REVIEW]) {
      await assert.rejects(
        db.exec(`set role anon; select ${call}`).finally(() => db.exec('reset role')),
        DENIED,
        call,
      );
    }
    await run(USERS.admin, `select ${REVIEWS}`);
  });

  it('lets only a reviewer call the private functions directly', async () => {
    for (const role of ['editor', 'viewer', 'otherViewer', 'auditor'] as const) {
      await assert.rejects(run(USERS[role], `select ${REVIEWS}`), DENIED, role);
      await assert.rejects(run(USERS[role], `select ${REVIEW}`), DENIED, role);
    }
    for (const role of ['admin', 'manager'] as const) {
      await run(USERS[role], `select ${REVIEWS}`);
      await run(USERS[role], `select ${REVIEW}`);
    }
  });

  it('lets the reviewing manager and an admin set valid_until', async () => {
    assert.equal((await update(USERS.manager, `valid_until = '2026-06-30'`)).rows.length, 1);
    assert.equal(await validity(), '2026-06-30');
    assert.equal((await update(USERS.admin, 'valid_until = null')).rows.length, 1);
    assert.equal(await validity(), null);
  });

  it('refuses a date before valid_from with 22023, for a manager and an admin', async () => {
    for (const role of ['manager', 'admin'] as const) {
      await assert.rejects(update(USERS[role], `valid_until = '2025-12-31'`), { code: '22023' });
    }
    assert.equal(await validity(), null);
  });

  it('changes nothing for a viewer or an editor', async () => {
    for (const role of ['viewer', 'editor', 'otherViewer'] as const) {
      assert.equal((await update(USERS[role], `valid_until = '2026-06-30'`)).rows.length, 0);
    }
    assert.equal(await validity(), null);
  });

  it('lets a manager change valid_until only, an admin any column', async () => {
    await assert.rejects(update(USERS.manager, `valid_from = '2025-01-01'`), DENIED);
    await assert.rejects(update(USERS.manager, `review_status = 'verified'`), DENIED);
    await assert.rejects(
      update(USERS.manager, `valid_until = '2026-06-30', valid_from = '2025-01-01'`),
      DENIED,
    );
    assert.equal((await update(USERS.admin, `valid_from = '2025-12-01'`)).rows.length, 1);
    await update(USERS.admin, `valid_from = '2026-01-01'`);
  });

  it('stamps updated_at when the date changes', async () => {
    await db.exec(`update public.registry_versions set updated_at = '2020-01-01'
      where id = '${VERSION}'`);
    await update(USERS.manager, `valid_until = '2026-07-01'`);
    const { rows } = await db.query<{ fresh: boolean }>(
      `select updated_at > '2021-01-01' as fresh from public.registry_versions
       where id = '${VERSION}'`,
    );
    assert.equal(rows[0]?.fresh, true);
  });

  it('has dropped the old public functions', async () => {
    const { rows } = await db.query(`select proname from pg_proc
      where pronamespace = 'public'::regnamespace
        and proname in ('registry_reviews', 'registry_review', 'set_registry_validity')`);
    assert.deepEqual(rows, []);
  });
});
