import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { migratedDatabase } from './pglite.ts';

// #456: the engagement request and approach functions that the api routes replaced are gone,
// with the private helpers only they used. A later migration that brings one back fails here.
// save_answer stayed for portal_answer_approach until #487 dropped both
// (old-portal-functions-dropped-test.ts).

const DROPPED = [
  'public.create_engagement_request',
  'public.update_engagement_request',
  'public.cancel_engagement_request',
  'public.record_supplier_approaches',
  'public.request_approaches',
  'public.record_approach_answer',
  'public.extend_approach_deadline',
  'public.last_approaches',
  'public.award_engagement_request',
  'private.request_status_for_change',
  'private.require_request_editor',
  'private.approach_deadline',
  'private.sealed_json',
];

describe('old engagement functions', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
  });
  after(async () => {
    await db.close();
  });

  it('exist in no overload after all migrations', async () => {
    const { rows } = await db.query<{ name: string }>(
      `select n.nspname || '.' || p.proname as name from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname || '.' || p.proname = any($1)`,
      [DROPPED],
    );
    assert.deepEqual(rows, []);
  });

  it('leave the helpers that other code still uses', async () => {
    const { rows } = await db.query<{ name: string }>(
      `select p.proname as name from pg_proc p
       where p.pronamespace = 'private'::regnamespace and p.proname = any($1) order by 1`,
      [['approach_sealed', 'request_closed', 'request_unit']],
    );
    assert.deepEqual(
      rows.map((row) => row.name),
      ['approach_sealed', 'request_closed', 'request_unit'],
    );
  });
});
