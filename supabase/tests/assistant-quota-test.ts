import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

interface Quota {
  allowed: boolean;
  reason: string | null;
  used_today: number;
  month_cost_usd: string;
}

async function quota(db: PGlite, user: string): Promise<Quota> {
  return as(db, user, async () => {
    const result = await db.query<Quota>('select * from public.assistant_quota()');
    const row = result.rows[0];
    assert.ok(row);
    return row;
  });
}

interface Opts {
  at?: string;
  cost?: number;
}

async function turns(db: PGlite, who: [string, number], opts: Opts = {}): Promise<void> {
  const { at = 'now()', cost = 0 } = opts;
  await db.query(
    `insert into public.assistant_turns (user_id, model, created_at, cost_usd)
     select $1, 'm', ${at}, $2 from generate_series(1, $3)`,
    [who[0], cost, who[1]],
  );
}

describe('assistant_quota', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await db.exec('delete from public.assistant_turns');
    await db.exec('update private.assistant_settings set monthly_cap_usd = 27');
  });

  it('allows only admins', async () => {
    for (const u of [USERS.viewer, USERS.editor, USERS.manager, USERS.auditor]) {
      const q = await quota(db, u);
      assert.equal(q.allowed, false);
      assert.equal(q.reason, 'role');
    }
    assert.equal((await quota(db, USERS.admin)).allowed, true);
  });

  it('stops at 50 turns a day, not 49', async () => {
    await turns(db, [USERS.admin, 49]);
    const q = await quota(db, USERS.admin);
    assert.deepEqual([q.allowed, q.reason, q.used_today], [true, null, 49]);
    await turns(db, [USERS.admin, 1]);
    const full = await quota(db, USERS.admin);
    assert.deepEqual([full.allowed, full.reason], [false, 'daily_limit']);
  });

  it('counts only own turns of the current Israel day', async () => {
    await turns(db, [USERS.viewer, 5]);
    await turns(db, [USERS.admin, 3], { at: "now() - interval '2 days'" });
    await turns(db, [USERS.admin, 2]);
    assert.equal((await quota(db, USERS.admin)).used_today, 2);
  });

  it('stops everyone at the monthly cap', async () => {
    await turns(db, [USERS.viewer, 1], { cost: 26.9 });
    assert.equal((await quota(db, USERS.admin)).allowed, true);
    await turns(db, [USERS.viewer, 1], { cost: 0.1 });
    const over = await quota(db, USERS.admin);
    assert.equal(over.allowed, false);
    assert.equal(over.reason, 'monthly_cap');
    assert.equal(Number(over.month_cost_usd), 27);
  });

  it('ignores the previous month', async () => {
    const at = "date_trunc('month', now()) - interval '2 days'";
    await turns(db, [USERS.admin, 1], { at, cost: 30 });
    const q = await quota(db, USERS.admin);
    assert.equal(q.allowed, true);
    assert.equal(Number(q.month_cost_usd), 0);
  });

  it('reads the cap from the settings row', async () => {
    await turns(db, [USERS.admin, 1], { cost: 5 });
    await db.exec('update private.assistant_settings set monthly_cap_usd = 5');
    assert.equal((await quota(db, USERS.admin)).reason, 'monthly_cap');
  });

  it('is denied to anon', async () => {
    await assert.rejects(as(db, null, () => db.query('select * from public.assistant_quota()')));
  });
});
