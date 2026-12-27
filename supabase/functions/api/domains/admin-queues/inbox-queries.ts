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

/** The waiting items of the given types, the longest wait first. */
export async function waitingItems(db: Db, types: readonly InboxType[]): Promise<Inbox['items']> {
  const parts = sql.join(
    types.map((type) => PARTS[type]),
    sql` union all `,
  );
  const result = await sql<{ items: Inbox['items'] }>`
    with waiting (type, id, name, what, value, source, since) as (${parts})
    select coalesce(jsonb_agg(to_jsonb(w) order by w.since, w.id), '[]'::jsonb) as items
    from waiting w`.execute(db);
  return result.rows[0]?.items ?? [];
}
