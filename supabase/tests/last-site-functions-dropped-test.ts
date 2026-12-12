import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { migratedDatabase } from './pglite.ts';

// #489: the last public functions the site called are gone; the api routes call the private
// functions of 20261231000300 instead. A later migration that brings one back fails here.

const DROPPED = [
  'approve_profile',
  'request_access_change',
  'decide_membership',
  'suggest_supplier_kinds',
  'decide_kind_suggestion',
  'submit_supplier_change',
  'usage_summary',
  'error_summary',
  'record_usage_events',
  'record_web_telemetry',
];
const KEPT = [
  'decide_kind_suggestion',
  'record_usage_events',
  'record_web_telemetry',
  'request_access_change',
  'submit_supplier_change',
  'suggest_supplier_kinds',
  'usage_summary',
];

describe('the last site functions', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
  });
  after(async () => {
    await db.close();
  });

  const named = async (schema: string, names: string[]) => {
    const { rows } = await db.query<{ name: string }>(
      `select distinct p.proname as name from pg_proc p
       where p.pronamespace = $1::regnamespace and p.proname = any($2) order by 1`,
      [schema, names],
    );
    return rows.map((row) => row.name);
  };

  it('exist in no public overload after all migrations', async () => {
    assert.deepEqual(await named('public', DROPPED), []);
  });

  it('leave the private functions the routes call', async () => {
    assert.deepEqual(await named('private', KEPT), KEPT);
  });
});
