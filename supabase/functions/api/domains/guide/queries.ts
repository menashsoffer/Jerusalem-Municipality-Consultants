import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The procurement guide (migration 20270101000000), read as the caller: RLS shows it to every
// member and to nobody else.

export function parties(db: Db) {
  return db.selectFrom('guide_parties').select(['id', 'name', 'color']).orderBy('id').execute();
}

export function processes(db: Db) {
  return db
    .selectFrom('guide_processes as p')
    .select(['p.id', 'p.title', 'p.subtitle', 'p.hidden_in_source'])
    .orderBy('p.id')
    .execute();
}

export function menuItems(db: Db) {
  return db
    .selectFrom('guide_menu_items')
    .select(['id', 'menu', 'label', 'process_id', 'target_menu', 'url'])
    .orderBy('sort')
    .execute();
}

export function supplierDocuments(db: Db) {
  return db
    .selectFrom('guide_supplier_documents')
    .select(['requirement', 'licensed_dealer', 'exempt_dealer', 'nonprofit'])
    .orderBy('id')
    .execute();
}

export function steps(db: Db, process: number) {
  return db
    .selectFrom('guide_steps')
    .select(['id', 'source_row', 'source_col', 'kind', 'body', 'party_id', 'popup'])
    .select(['has_amount', 'verification'])
    .where('process_id', '=', process)
    .orderBy('source_row')
    .orderBy('source_col')
    .execute();
}

export function transitions(db: Db, process: number) {
  return db
    .selectFrom('guide_transitions')
    .select(['from_step', 'to_step', 'verification'])
    .where('process_id', '=', process)
    .orderBy('id')
    .execute();
}

export function links(db: Db, process: number) {
  return db
    .selectFrom('guide_links as l')
    .innerJoin('guide_steps as s', 's.id', 'l.step_id')
    .select(['l.step_id', 'l.kind', 'l.url', 'l.target_process_id'])
    .where('s.process_id', '=', process)
    .orderBy('l.id')
    .execute();
}

/**
 * Steps whose title, text or popup holds any of the words, most words first; at most `limit`
 * rows. Each pattern is a bound LIKE value, never SQL text.
 */
export function matchingSteps(db: Db, patterns: readonly string[], limit: number) {
  const text = sql`(p.title || ' ' || s.body || ' ' || coalesce(s.popup, ''))`;
  const hits = patterns.map((pattern) => sql`(${text} ilike ${pattern})::int`);
  const score = sql<number>`(${sql.join(hits, sql` + `)})`;
  return db
    .selectFrom('guide_steps as s')
    .innerJoin('guide_processes as p', 'p.id', 's.process_id')
    .select(['p.id as process_id', 'p.title', 's.id as step_id', 's.body', score.as('score')])
    .where(score, '>', 0)
    .orderBy(score, 'desc')
    .orderBy('p.id')
    .orderBy('s.source_row')
    .limit(limit)
    .execute();
}
