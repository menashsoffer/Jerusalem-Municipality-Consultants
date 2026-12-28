import { sql, type RawBuilder } from 'kysely';

import type { Db } from '../../server/db.ts';
import type { Inbox, InboxType } from './inbox-schemas.ts';

// Everything that waits, read as the caller, so RLS decides again which rows are seen. The
// filters are those of the counts in overview/queries.ts: the two must agree.

export async function inboxRoles(db: Db) {
  const result = await sql<{ admin: boolean; manager: boolean }>`select
    private.is_admin() as admin,
    private.has_role(array['unit_manager']) as manager`.execute(db);
  return result.rows[0] ?? { admin: false, manager: false };
}

/** Each part answers: type, id, name, what, value, source, since. */
const PARTS: Readonly<Record<InboxType, RawBuilder<unknown>>> = {
  identifier: sql`select 'identifier' as type, c.id, s.display_name as name, c.scheme as what,
      c.value, c.source, c.found_at as since
    from public.identifier_candidates c join public.suppliers s on s.id = c.supplier_id
    where c.status = 'pending'`,
  kind: sql`select 'kind', k.id, s.display_name, k.suggested_kind, null, k.strength, k.created_at
    from public.kind_suggestions k join public.suppliers s on s.id = k.supplier_id
    where k.status = 'pending'`,
  category: sql`select 'category', r.id, r.proposed_name, null, p.name, null, r.created_at
    from public.category_requests r left join public.categories p on p.id = r.parent_id
    where r.status = 'pending'`,
  threshold: sql`select 'threshold', t.id, t.valid_from::text, null, t.no_tender_max::text,
      t.source, t.created_at
    from public.threshold_proposals t where t.status = 'pending'`,
  link: sql`select 'link', a.id, s.display_name, a.status,
      nullif(concat_ws(' ', p.first_name, p.last_name), ''), a.method, a.created_at
    from public.supplier_accounts a join public.suppliers s on s.id = a.supplier_id
    left join public.portal_people p on p.user_id = a.user_id
    where a.status = 'pending' or (a.status = 'active' and a.method = 'email_match'
      and a.created_at > now() - interval '7 days')`,
  document: sql`select 'document', d.id, s.display_name, d.kind, d.valid_until::text, null,
      d.created_at
    from public.supplier_documents d join public.suppliers s on s.id = d.supplier_id
    where d.status = 'pending'`,
  access: sql`select 'access', p.user_id, concat_ws(' ', p.first_name, p.last_name), 'sign_up',
      u.name, null, p.created_at
    from public.profiles p left join public.org_units u on u.id = p.unit_id
    where p.status = 'pending'
    union all
    select 'access', r.id, nullif(concat_ws(' ', p.first_name, p.last_name), ''), r.kind,
      u.name, null, r.created_at
    from public.access_change_requests r
    left join public.profiles p on p.user_id = r.user_id
    left join public.org_units u on u.id = r.unit_id
    where r.status = 'pending' and private.may_decide_change(r)`,
};

/** The candidate `c` is the only number that waits for its supplier. */
const ALONE = sql<boolean>`not exists (select 1 from public.identifier_candidates o
  where o.supplier_id = c.supplier_id and o.id <> c.id and o.status = 'pending')`;

export type WaitingRow = Omit<Inbox['items'][number], 'bulk'> & { readonly alone: boolean };

/** The waiting items of the given types, the longest wait first. */
export async function waitingItems(db: Db, types: readonly InboxType[]): Promise<WaitingRow[]> {
  const parts = sql.join(
    types.map((type) => PARTS[type]),
    sql` union all `,
  );
  const result = await sql<{ items: WaitingRow[] }>`
    with waiting (type, id, name, what, value, source, since) as (${parts}),
    rows as (
      select w.*, c.registrar_name as registered, c.registrar_status, ${ALONE} as alone
      from waiting w
      left join public.identifier_candidates c on w.type = 'identifier' and c.id = w.id
    )
    select coalesce(jsonb_agg(to_jsonb(r) order by r.since, r.id), '[]'::jsonb) as items
    from rows r`.execute(db);
  return result.rows[0]?.items ?? [];
}

/** What decides whether a waiting candidate may be decided in bulk; undefined when none waits. */
export async function identifierFacts(db: Db, id: string) {
  const result = await sql<{ supplier: string; registered: string | null; alone: boolean }>`
    select s.display_name as supplier, c.registrar_name as registered, ${ALONE} as alone
    from public.identifier_candidates c join public.suppliers s on s.id = c.supplier_id
    where c.id = ${id}::uuid and c.status = 'pending'`.execute(db);
  return result.rows[0];
}
