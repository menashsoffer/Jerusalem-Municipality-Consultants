import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

describe('assistant_turns', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  // Only the Edge Function writes the log, with the secret key: here, the database owner.
  const serviceInsert = (user: string, extra = 'input_tokens', value = '0') =>
    db.query(
      `insert into public.assistant_turns (user_id, model, question, ${extra})
       values ($1, 'm', 'q', ${value})`,
      [user],
    );
  const userInsert = (user: string) =>
    as(db, user, () =>
      db.query("insert into public.assistant_turns (user_id, model) values ($1, 'm')", [user]),
    );
  const count = (user: string | null) =>
    as(db, user, async () => {
      const r = await db.query<{ n: number }>(
        'select count(*)::int as n from public.assistant_turns',
      );
      return r.rows[0]?.n;
    });

  it('denies direct inserts to signed-in users', async () => {
    await assert.rejects(userInsert(USERS.viewer));
    await assert.rejects(userInsert(USERS.admin));
    const r = await db.query('select 1 from public.assistant_turns');
    assert.equal(r.rows.length, 0);
  });

  it('rejects negative tokens and cost from the service role', async () => {
    for (const column of ['input_tokens', 'cached_input_tokens', 'output_tokens', 'cost_usd']) {
      await assert.rejects(serviceInsert(USERS.viewer, column, '-1'), /nonneg/u);
    }
    await serviceInsert(USERS.viewer);
  });

  it('shows rows to the owner and admin only', async () => {
    assert.equal(await count(USERS.viewer), 1);
    assert.equal(await count(USERS.editor), 0);
    assert.equal(await count(USERS.admin), 1);
    await assert.rejects(count(null));
  });

  it('denies update and delete to everyone', async () => {
    for (const u of [USERS.viewer, USERS.admin, null]) {
      await assert.rejects(
        as(db, u, () => db.query("update public.assistant_turns set model = 'x'")),
      );
      await assert.rejects(as(db, u, () => db.query('delete from public.assistant_turns')));
    }
  });

  it('purges old text and keeps tokens and cost', async () => {
    await db.exec(`insert into public.assistant_turns
      (user_id, model, question, answer, tools, input_tokens, output_tokens, cost_usd, created_at)
      values ('${USERS.admin}', 'm', 'old q', 'old a', '{t}', 10, 20, 0.5,
        now() - interval '91 days')`);
    await db.exec('select private.assistant_purge_old_text()');
    const old = await db.query<Record<string, unknown>>(
      `select question, answer, tools, input_tokens, output_tokens, cost_usd
       from public.assistant_turns where input_tokens = 10`,
    );
    assert.deepEqual(old.rows[0], {
      question: null,
      answer: null,
      tools: ['t'],
      input_tokens: 10,
      output_tokens: 20,
      cost_usd: '0.500000',
    });
    const recent = await db.query("select 1 from public.assistant_turns where question = 'q'");
    assert.equal(recent.rows.length, 1);
  });

  it('cannot be purged by users', async () => {
    for (const u of [USERS.admin, null]) {
      await assert.rejects(as(db, u, () => db.query('select private.assistant_purge_old_text()')));
    }
  });

  // The function writes with the secret key, which is the service_role, not the owner. Production
  // gives new public tables no insert or select to service_role, so the grant must be explicit.
  it('lets the service role write and read back the log', async () => {
    await db.exec('set role service_role');
    try {
      const r = await db.query<{ id: string }>(
        `insert into public.assistant_turns (user_id, model, question)
         values ($1, 'm', 'q') returning id`,
        [USERS.admin],
      );
      assert.equal(r.rows.length, 1);
    } finally {
      await db.exec('reset role');
    }
  });
});
