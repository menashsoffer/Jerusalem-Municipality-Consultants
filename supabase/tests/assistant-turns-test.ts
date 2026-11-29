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

  const insert = (user: string, owner?: string) =>
    as(db, user, () =>
      owner === undefined
        ? db.query("insert into public.assistant_turns (model, question) values ('m', 'q')")
        : db.query("insert into public.assistant_turns (user_id, model) values ($1, 'm')", [owner]),
    );
  const count = (user: string | null) =>
    as(db, user, async () => {
      const r = await db.query<{ n: number }>(
        'select count(*)::int as n from public.assistant_turns',
      );
      return r.rows[0]?.n;
    });

  it('defaults user_id and rejects a foreign one', async () => {
    await insert(USERS.viewer);
    await assert.rejects(insert(USERS.viewer, USERS.editor));
    const r = await db.query<{ user_id: string }>('select user_id from public.assistant_turns');
    assert.deepEqual(
      r.rows.map((x) => x.user_id),
      [USERS.viewer],
    );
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
});
