import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';
import type { ChangeDecision } from './schemas.ts';

// Supplier writes. Each runs as the caller: the update policies decide which rows they may
// touch, and the check_status_change and check_rules triggers apply the rules.

export interface StatusColumns {
  readonly status: 'active' | 'inactive';
  readonly status_reason: string | null;
  readonly status_source: string | null;
  readonly status_changed_on: string | null;
}

export interface ChangeRow {
  readonly supplier_id: string;
  readonly change_kind: string;
  readonly contact_kind: string | null;
  readonly contact_id: string | null;
  readonly new_value: string;
  readonly reason: string | null;
}

export async function isAdmin(db: Db): Promise<boolean> {
  const result = await sql<{ admin: boolean }>`select private.is_admin() as admin`.execute(db);
  return result.rows[0]?.admin === true;
}

/** How many rows changed: 0 when the supplier is missing, merged or hidden from the caller. */
export async function updateStatus(db: Db, supplier: string, columns: StatusColumns) {
  const result = await db
    .updateTable('suppliers')
    .set(columns)
    .where('id', '=', supplier)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

/**
 * 0 when the change is decided already, or is not the caller's own staff change. The filter
 * keeps that answer now that a decider may update a waiting change too.
 */
export async function markChangeCancelled(db: Db, request: string) {
  const result = await db
    .updateTable('supplier_change_requests')
    .set({ status: 'cancelled' })
    .where('id', '=', request)
    .where('status', '=', 'pending')
    .where('origin', '=', 'staff')
    .where('created_by', '=', sql<string>`auth.uid()`)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

/** Admin, editor or unit manager: who may decide some change. */
export async function mayDecideChanges(db: Db): Promise<boolean> {
  const result = await sql<{ may: boolean }>`select private.is_admin()
    or private.has_role(array['editor', 'unit_manager']) as may`.execute(db);
  return result.rows[0]?.may === true;
}

/**
 * The SQL checks of a change, saving nothing; the caller's role is checked there too. The JSON
 * goes as text first: postgres.js would send a string typed as jsonb as a JSON string, not the
 * object (PGlite does not, so only the e2e journey caught it).
 */
export async function changeChecks(db: Db, change: unknown): Promise<unknown> {
  const result = await sql<{ result: unknown }>`select private.staff_change_checks(
    ${JSON.stringify(change)}::text::jsonb) as result`.execute(db);
  return result.rows[0]?.result;
}

/**
 * Inserts the change as the caller. The stage_change trigger fills in the checks, outcome,
 * status and author, refuses a red change and applies a green or admin one.
 */
export async function insertChange(db: Db, row: ChangeRow) {
  const result = await sql<{
    request_id: string;
    status: string;
    outcome: string;
    checks: unknown;
  }>`
    insert into public.supplier_change_requests
      (supplier_id, change_kind, contact_kind, contact_id, new_value, reason)
    values (${row.supplier_id}, ${row.change_kind}, ${row.contact_kind}, ${row.contact_id},
      ${row.new_value}, ${row.reason})
    returning id as request_id, status, outcome, checks`.execute(db);
  return result.rows[0];
}

/** 0 when the change is decided already or hidden; the trigger checks the rest. */
export async function markChangeDecided(db: Db, decision: ChangeDecision) {
  const result = await db
    .updateTable('supplier_change_requests')
    .set({ status: decision.approve ? 'approved' : 'rejected', decision_note: decision.note })
    .where('id', '=', decision.request)
    .where('status', '=', 'pending')
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

// The supplier page and a new pool membership. Times go out in JSON's form, as the old
// supplier_detail gave them, so the page shows the same text.

export function identifiersOf(db: Db, supplier: string) {
  return db
    .selectFrom('supplier_identifiers')
    .select(['id', 'scheme', 'value', 'review_status', 'source', 'registrar_status'])
    .select([
      'registry_details',
      sql<string | null>`to_jsonb(checked_at) #>> '{}'`.as('checked_at'),
    ])
    .where('supplier_id', '=', supplier)
    .orderBy('id')
    .execute();
}

/** Current contacts, each with its map answer when one was given for the value it has now. */
export function contactsOf(db: Db, supplier: string) {
  return db
    .selectFrom('supplier_contacts as c')
    .leftJoin('address_checks as a', (join) =>
      join.onRef('a.contact_id', '=', 'c.id').onRef('a.checked_value', '=', 'c.value'),
    )
    .select(['c.id', 'c.kind', 'c.value', 'c.is_valid', 'c.source_document_id', 'c.status'])
    .select(['a.result as map_result', 'a.map_label'])
    .where('c.supplier_id', '=', supplier)
    .where('c.status', '=', 'current')
    .orderBy('c.id')
    .execute();
}

/** The history of the supplier's rows, and of rows that once pointed at it. Admins only. */
export async function auditOf(db: Db, supplier: string) {
  const result = await sql<{
    id: number;
    table_name: string;
    row_id: string;
    operation: string;
    changes: unknown;
    created_at: string;
  }>`
    with related as (
      select 'suppliers'::text as table_name, s.id::text as row_id
        from public.suppliers s where s.id = ${supplier}
      union all select 'supplier_names', n.id::text
        from public.supplier_names n where n.supplier_id = ${supplier}
      union all select 'supplier_identifiers', i.id::text
        from public.supplier_identifiers i where i.supplier_id = ${supplier}
      union all select 'supplier_contacts', c.id::text
        from public.supplier_contacts c where c.supplier_id = ${supplier}
      union all select 'memberships', m.id::text
        from public.memberships m where m.supplier_id = ${supplier}
    ), discovered as (
      select a.table_name, a.row_id from public.audit_log a
      where a.table_name in ('suppliers', 'supplier_names', 'supplier_identifiers',
          'supplier_contacts', 'memberships')
        and (a.changes -> 'supplier_id' ->> 'old' = ${supplier}
          or a.changes -> 'supplier_id' ->> 'new' = ${supplier})
    ), ids as (select * from related union select * from discovered)
    select a.id::float8 as id, a.table_name, a.row_id, a.operation, a.changes,
      to_jsonb(a.created_at) #>> '{}' as created_at
    from public.audit_log a
    where exists (select 1 from ids where ids.table_name = a.table_name and ids.row_id = a.row_id)
    order by a.created_at desc, a.id desc`.execute(db);
  return result.rows;
}

/** The registry and owning unit of a pool version, when the field belongs to that registry. */
export function placeOf(db: Db, version: string, field: string) {
  return db
    .selectFrom('registry_versions as v')
    .innerJoin('registries as r', 'r.id', 'v.registry_id')
    .innerJoin('registry_fields as f', 'f.registry_id', 'v.registry_id')
    .select(['r.owner_unit_id as unit'])
    .where('v.id', '=', version)
    .where('f.id', '=', field)
    .executeTakeFirst();
}

/** Admin, or editor or unit manager of the unit that owns the registry. */
export async function mayWriteIn(db: Db, unit: string | null): Promise<boolean> {
  const result = await sql<{ may: boolean }>`select private.is_admin()
    or coalesce(private.has_role(array['editor', 'unit_manager'], ${unit}::uuid)
      and ${unit}::uuid is not null, false) as may`.execute(db);
  return result.rows[0]?.may === true;
}

export async function isActiveSupplier(db: Db, supplier: string): Promise<boolean> {
  const row = await db
    .selectFrom('suppliers')
    .select('id')
    .where('id', '=', supplier)
    .where('status', '=', 'active')
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Who holds an official number (not a personal id, not rejected). The lock keeps two saves of
 * the same number from both finding it free.
 */
export async function holdersOf(db: Db, number: string): Promise<string[]> {
  await sql`select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(${number}, 0))`.execute(db);
  const rows = await db
    .selectFrom('supplier_identifiers')
    .select('supplier_id')
    .where('value', '=', number)
    .where('scheme', '<>', 'personal_id')
    .where('review_status', '<>', 'rejected')
    .execute();
  return rows.map((row) => row.supplier_id);
}

export async function insertSupplier(db: Db, name: string, kind: string): Promise<string> {
  const row = await db
    .insertInto('suppliers')
    .values({ display_name: name, entity_kind: kind })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export interface IdentifierRow {
  readonly supplier_id: string;
  readonly scheme: string;
  readonly value: string;
}

export async function insertIdentifier(db: Db, row: IdentifierRow) {
  await db.insertInto('supplier_identifiers').values(row).execute();
}

export interface MembershipRow {
  readonly supplier_id: string;
  readonly registry_version_id: string;
  readonly registry_field_id: string;
  readonly registered_from: string | null;
  readonly registered_until: string | null;
  readonly engagement_started_on: string | null;
}

export async function insertMembership(db: Db, row: MembershipRow) {
  await db
    .insertInto('memberships')
    .values({ ...row, dates_source: 'internal_registry' })
    .execute();
}

/** A phone or email the supplier has already is left as it is. */
export interface ContactRow {
  readonly supplier_id: string;
  readonly kind: 'phone' | 'email';
  readonly value: string;
}

/** A phone or email the supplier has already is left as it is. */
export async function addContact(db: Db, row: ContactRow) {
  await db
    .insertInto('supplier_contacts')
    .values(row)
    .onConflict((conflict) => conflict.doNothing())
    .execute();
}
