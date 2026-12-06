-- #408: portal_supplier, portal_changes and portal_propose_change move to the api function
-- (routes portal/supplier, changes, changes/propose), which runs as the caller (server-layer
-- guide, section 3.6).
-- - The two reads stay in self-checking security definer helpers: a policy cannot expose the
--   joined rows (identifiers, memberships) or hide the checks of a proposal safely.
-- - The rules of portal_propose_change move to the table: the before-insert trigger sends a
--   supplier proposal (origin = 'supplier') to private.stage_supplier_change, which checks it,
--   limits it and stamps status, checks, outcome, old value, author and account. A column grant
--   and a policy let a linked supplier insert only for its own suppliers.
-- The supplier cannot read its proposal rows (they hold the checks), so an insert returns
-- nothing: the caller sends the id itself and the route answers with it.
-- The old portal_* functions stay until the site has switched.

-- What portal_supplier returned. The helper checks the caller's link itself.
create function private.portal_supplier_read(supplier_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  my_role text := private.portal_role(supplier_id);
  s public.suppliers;
begin
  if my_role is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  select * into s from public.suppliers where id = supplier_id;
  return jsonb_build_object('id', s.id, 'name', s.display_name, 'entity_kind', s.entity_kind,
    'website', s.website, 'role', my_role,
    'other_names', coalesce((select jsonb_agg(n.name order by n.name)
      from public.supplier_names n where n.supplier_id = s.id
        and n.normalized_name <> s.normalized_name), '[]'::jsonb),
    'identifiers', private.portal_identifiers(s.id, my_role = 'owner'),
    'contacts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind,
      'value', c.value) order by c.kind, c.value) from public.supplier_contacts c
      where c.supplier_id = s.id and c.status = 'current'), '[]'::jsonb),
    'memberships', private.portal_memberships(s.id));
end;
$$;

-- What portal_changes returned: the supplier's proposals, newest first, without the checks.
create function private.portal_changes_read(supplier_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.portal_role(supplier_id) is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.change_kind,
      'contact_kind', r.contact_kind, 'old_value', r.old_value, 'new_value', r.new_value,
      'status', r.status, 'decision_note', r.decision_note, 'created_at', r.created_at,
      'decided_at', r.decided_at, 'mine', r.created_by = auth.uid())
      order by r.created_at desc, r.id)
    from public.supplier_change_requests r
    where r.supplier_id = portal_changes_read.supplier_id and r.origin = 'supplier'),
    '[]'::jsonb);
end;
$$;

-- As portal_propose_change, on the row the caller sent: everything the server decides is set
-- here, never taken from the caller. Only the insert trigger may call it.
create function private.stage_supplier_change(r public.supplier_change_requests)
returns public.supplier_change_requests language plpgsql volatile security definer
set search_path = '' as $$
declare
  change jsonb := private.request_change(r);
  s public.suppliers;
  checks jsonb;
  reason text := nullif(trim(r.reason), '');
begin
  if pg_trigger_depth() = 0 then
    raise exception 'Only a change request may call this' using errcode = '42501';
  end if;
  perform private.require_portal_caller();
  s := private.portal_change_target(change);
  checks := private.supplier_change_checks(s, change);
  if private.change_outcome(checks) = 'red' then
    raise exception 'reason:proposal_blocked' using errcode = '22023';
  end if;
  if (reason is not null or r.change_kind = 'rename')
    and private.text_problem(reason, 3, 500, 2) is not null then
    raise exception 'reason:change_reason_required' using errcode = '22023';
  end if;
  if exists (select 1 from public.supplier_change_requests p where p.supplier_id = s.id
    and p.origin = 'supplier' and p.status = 'pending' and p.change_kind = r.change_kind
    and p.contact_id is not distinct from r.contact_id
    and p.contact_kind is not distinct from r.contact_kind) then
    raise exception 'reason:proposal_pending' using errcode = '23505';
  end if;
  if not private.take_quota('portal_change', 20, interval '1 day') then
    raise exception 'reason:too_many_attempts' using errcode = '54000';
  end if;
  r.reason := reason;
  r.new_value := trim(r.new_value);
  r.old_value := private.change_old_value(s, r.change_kind, r.contact_id);
  r.checks := checks;
  r.outcome := private.change_outcome(checks);
  r.status := 'pending';
  r.decided_by := null;
  r.decided_at := null;
  r.decision_note := null;
  r.created_by := auth.uid();
  r.origin := 'supplier';
  r.account_id := (select a.id from public.supplier_accounts a where a.user_id = auth.uid()
    and a.supplier_id = s.id and a.status = 'active');
  return r;
end;
$$;

-- Invoker on purpose (see 20261201230000): a staff insert goes to stage_staff_change as
-- before; a supplier insert goes to stage_supplier_change.
create or replace function private.stage_change_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  elsif tg_op = 'INSERT' and new.origin = 'supplier' then
    return private.stage_supplier_change(new);
  elsif tg_op = 'INSERT' then
    return private.stage_staff_change(new);
  elsif old.status = 'pending' and new.status = 'cancelled' then
    new.decision_note := old.decision_note;
    return new;
  elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
    return private.decide_staff_change(old, new);
  end if;
  raise exception 'A change request moves only from waiting to decided'
    using errcode = '42501';
end;
$$;

-- The caller sends the kind of author and the id; everything else is stamped by the trigger.
grant insert (origin, id) on public.supplier_change_requests to authenticated;
create policy supplier_change_requests_propose on public.supplier_change_requests
  for insert to authenticated
  with check (origin = 'supplier' and created_by = (select auth.uid())
    and supplier_id in (select private.my_supplier_ids()));

revoke all on function private.portal_supplier_read(uuid), private.portal_changes_read(uuid),
  private.stage_supplier_change(public.supplier_change_requests) from public, anon;
grant execute on function private.portal_supplier_read(uuid), private.portal_changes_read(uuid),
  private.stage_supplier_change(public.supplier_change_requests) to authenticated;
