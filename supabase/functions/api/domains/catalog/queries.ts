import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// The catalog's rows, read as the caller: RLS decides which suppliers, numbers and
// registrations each person sees. Each list is ordered by id, the order build.ts gives
// positions in. Dates are read as text (YYYY-MM-DD). Supplier rows follow below.

/** The caller's access (my_access) and the profile state, as the catalog sends them. */
export async function accessRows(db: Db, userId: string) {
  const access = await sql<{ a: Record<string, unknown> }>`select public.my_access() as a`.execute(
    db,
  );
  const profile = await db
    .selectFrom('profiles')
    .select('status')
    .where('user_id', '=', userId)
    .executeTakeFirst();
  const grants = await db
    .selectFrom('role_grants')
    .select(['role', 'unit_id'])
    .where('user_id', '=', userId)
    .where('revoked_at', 'is', null)
    .where((w) => w.or([w('expires_at', 'is', null), w('expires_at', '>', sql<string>`now()`)]))
    .orderBy('role')
    .orderBy(sql`unit_id nulls last`)
    .execute();
  return { access: access.rows[0]?.a ?? {}, state: profile?.status ?? null, grants };
}

/** The catalog version: the change counter and a hash of who reads it with which access. */
export async function versionOf(db: Db, userId: string, access: unknown): Promise<string> {
  const result = await sql<{ v: string }>`select c.counter::text || ':' ||
      md5(${userId}::uuid::text || ${JSON.stringify(access)}::text::jsonb::text) as v
    from private.catalog_version c where c.singleton`.execute(db);
  return result.rows[0]?.v ?? '';
}

export function registryRows(db: Db) {
  return db
    .selectFrom('registries')
    .select(['id', 'name', 'owner_unit_id', 'status'])
    .orderBy('id')
    .execute();
}

export function versionRows(db: Db) {
  return db
    .selectFrom('registry_versions')
    .select([
      'id',
      'registry_id',
      'source_document_id',
      (eb) => eb.cast<string | null>('valid_from', 'text').as('valid_from'),
      (eb) => eb.cast<string | null>('valid_until', 'text').as('valid_until'),
    ])
    .orderBy('id')
    .execute();
}

export function fieldRows(db: Db) {
  return db
    .selectFrom('registry_fields')
    .select(['id', 'registry_id', 'source_text'])
    .orderBy('id')
    .execute();
}

export function categoryRows(db: Db) {
  return db
    .selectFrom('categories')
    .select(['id', 'name', 'parent_id'])
    .where('active', '=', true)
    .orderBy('id')
    .execute();
}

export function fieldCategoryRows(db: Db) {
  return db
    .selectFrom('registry_field_categories')
    .select(['registry_field_id', 'category_id'])
    .orderBy('registry_field_id')
    .orderBy('category_id')
    .execute();
}

export function unitRows(db: Db) {
  return db.selectFrom('org_units').select(['id', 'name']).orderBy('id').execute();
}

export function documentRows(db: Db) {
  return db.selectFrom('source_documents').select(['id', 'url']).orderBy('id').execute();
}

export function supplierRows(db: Db) {
  return db
    .selectFrom('suppliers')
    .select([
      'id',
      'display_name',
      'entity_kind',
      'status',
      'website',
      'review_status',
      'note',
      'status_reason',
      'status_source',
      (eb) => eb.cast<string | null>('status_changed_on', 'text').as('status_changed_on'),
    ])
    .where('status', '<>', 'merged')
    .orderBy('id')
    .execute();
}

export function nameRows(db: Db) {
  return db
    .selectFrom('supplier_names')
    .select(['id', 'supplier_id', 'name', 'kind', 'source_document_id'])
    .orderBy('id')
    .execute();
}

export function membershipRows(db: Db) {
  return db
    .selectFrom('memberships')
    .select([
      'id',
      'supplier_id',
      'registry_version_id',
      'registry_field_id',
      'name_as_published',
      'source_page',
      (eb) => eb.cast<string | null>('registered_from', 'text').as('registered_from'),
      (eb) => eb.cast<string | null>('registered_until', 'text').as('registered_until'),
      (eb) => eb.cast<string | null>('engagement_started_on', 'text').as('engagement_started_on'),
      'dates_source',
      'review_status',
    ])
    .where('review_status', 'not in', ['rejected', 'removed'])
    .orderBy('id')
    .execute();
}

/** Numbers that were not rejected; RLS hides a private person's number from most roles. */
export function identifierRows(db: Db) {
  return db
    .selectFrom('supplier_identifiers')
    .select(['supplier_id', 'scheme', 'value', 'review_status'])
    .where('review_status', '<>', 'rejected')
    .orderBy('value')
    .execute();
}

export function pendingCandidateRows(db: Db) {
  return db
    .selectFrom('identifier_candidates')
    .select('supplier_id')
    .distinct()
    .where('status', '=', 'pending')
    .execute();
}

export function venueRows(db: Db) {
  return db
    .selectFrom('venue_specs')
    .select([
      'supplier_id',
      'capacity',
      'capacity_text',
      'hall_size',
      'stage_size',
      'screen',
      'sound',
      'lighting',
      'survey_year',
    ])
    .execute();
}

export function contactRows(db: Db) {
  return db
    .selectFrom('supplier_contacts')
    .select(['supplier_id', 'kind'])
    .distinct()
    .where('status', '=', 'current')
    .orderBy('kind')
    .execute();
}
