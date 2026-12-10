// The private functions of 20261231000300 run as their owner and are executable by any
// signed-in user, so each must refuse a caller the old public function refused (#489).
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const MISSING = '43000000-0000-0000-0000-0000000000ff';

async function refusal(db: PGlite, user: string | null, sql: string): Promise<string> {
  try {
    await as(db, user, () => db.query(sql));
  } catch (error) {
    return (error as { code?: string }).code ?? 'none';
  }
  return 'allowed';
}

describe('the private functions behind the last api routes', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => db.close());

  it('refuse a caller without the role the old function asked for', async () => {
    const calls: [string | null, string][] = [
      [USERS.viewer, 'select private.suggest_supplier_kinds()'],
      [USERS.viewer, `select private.decide_kind_suggestion('${MISSING}', true)`],
      [USERS.editor, "select private.usage_summary('2026-01-01', '2026-01-02')"],
      [USERS.pending, "select private.request_access_change('details', 'סיבה טובה', null)"],
      [USERS.pending, `select private.record_web_telemetry('[{"name": "LCP"}]')`],
      [USERS.blocked, `select private.record_web_telemetry('[{"name": "LCP"}]')`],
    ];
    for (const [user, sql] of calls) assert.equal(await refusal(db, user, sql), '42501', sql);
  });

  it('give nothing to a caller without a sign-in', async () => {
    const telemetry = `select private.record_web_telemetry('[{"name": "LCP"}]')`;
    const usage = `select private.record_usage_events('[{"kind": "visit_start"}]')`;
    for (const sql of [telemetry, usage]) assert.equal(await refusal(db, null, sql), '42501');
  });

  it('keep the kind change for decide_kind_suggestion alone', async () => {
    const sql = `select private.submit_supplier_change('{"kind": "rename"}')`;
    assert.equal(await refusal(db, USERS.admin, sql), '42501');
  });

  it('let an admin run the usage summary', async () => {
    const sql = "select private.usage_summary('2026-01-01', '2026-01-02')";
    assert.equal(await refusal(db, USERS.admin, sql), 'allowed');
  });
});
