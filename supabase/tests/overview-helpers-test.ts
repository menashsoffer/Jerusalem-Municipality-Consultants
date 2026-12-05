import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

// The guarded helpers behind the overview routes (#344): granted to authenticated, so each one
// must refuse a caller who is not an active member when called directly.

const HELPERS = [
  'select private.identified_suppliers()',
  'select * from private.membership_counts()',
  "select * from private.lapsed_pools('2026-12-01')",
  'select private.awaiting_award()',
  'select * from private.popular_search_terms()',
  "select private.count_search('הדרכה')",
];

describe('overview helpers', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('refuse a direct call from anyone who is not an active member', async () => {
    for (const user of [USERS.pending, USERS.blocked]) {
      for (const sql of HELPERS) {
        await assert.rejects(
          as(db, user, () => db.query(sql)),
          /Only active members/u,
          `${user}: ${sql}`,
        );
      }
    }
  });

  it('are closed to anonymous callers', async () => {
    const names = [
      'private.identified_suppliers()',
      'private.membership_counts()',
      'private.lapsed_pools(date)',
      'private.awaiting_award()',
      'private.popular_search_terms()',
      'private.count_search(text)',
    ];
    for (const name of names) {
      const result = await db.query<{ allowed: boolean }>(
        `select has_function_privilege('anon', $1, 'execute') as allowed`,
        [name],
      );
      assert.equal(result.rows[0]?.allowed, false, name);
    }
  });

  it('answer an active member', async () => {
    const result = await as(db, USERS.viewer, () =>
      db.query<{ n: number }>('select private.identified_suppliers() as n'),
    );
    assert.equal(typeof result.rows[0]?.n, 'number');
  });

  it('logs only a word already in the kept form', async () => {
    for (const word of ['  הדרכה', 'Legal', '0521234567', 'א']) {
      await assert.rejects(
        as(db, USERS.viewer, () => db.query('select private.count_search($1)', [word])),
        /invalid:search_term/u,
        word,
      );
    }
    await as(db, USERS.viewer, () => db.query("select private.count_search('legal advice')"));
    const kept = await db.query<{ term: string; hits: number }>(
      'select term, hits from private.search_terms',
    );
    assert.deepEqual(kept.rows, [{ term: 'legal advice', hits: 1 }]);
  });
});
