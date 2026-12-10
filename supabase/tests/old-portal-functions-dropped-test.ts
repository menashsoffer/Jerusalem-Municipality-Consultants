import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { migratedDatabase } from './pglite.ts';

// #487: the supplier portal functions that the /portal routes replaced are gone, with the
// private helpers only they used. A later migration that brings one back fails here.

const DROPPED = [
  'public.portal_me',
  'public.portal_find_supplier',
  'public.portal_request_link',
  'public.portal_accept_invite',
  'public.portal_supplier',
  'public.portal_changes',
  'public.portal_propose_change',
  'public.portal_documents',
  'public.portal_save_document',
  'public.portal_members',
  'public.portal_invite_member',
  'public.portal_cancel_invite',
  'public.portal_remove_member',
  'public.portal_approaches',
  'public.portal_answer_approach',
  'public.portal_withdraw_answer',
  'public.cancel_supplier_change',
  'private.save_answer',
  'private.portal_open_approach',
];

describe('old portal functions', () => {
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

  it('leave the helpers the routes still call', async () => {
    const { rows } = await db.query<{ name: string }>(
      `select p.proname as name from pg_proc p
       where p.pronamespace = 'private'::regnamespace and p.proname = any($1) order by 1`,
      [['portal_lock_approach', 'portal_me_read', 'portal_response_read', 'require_portal_owner']],
    );
    assert.deepEqual(
      rows.map((row) => row.name),
      ['portal_lock_approach', 'portal_me_read', 'portal_response_read', 'require_portal_owner'],
    );
  });
});
