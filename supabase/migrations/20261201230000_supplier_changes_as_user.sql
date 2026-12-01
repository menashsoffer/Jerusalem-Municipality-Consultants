-- check_supplier_change, submit_supplier_change and decide_supplier_change move to the api
-- function (#338, server-layer guide section 3.6). The caller now inserts and decides a change
-- request as itself, so what those functions guarded moves to triggers on the table:
-- - a new staff change gets its checks, outcome, status and author here, never from the caller,
--   a red change is refused, and a green or admin change is applied at once;
-- - a decision is checked again (role, not one's own, a reason to reject, still current and not
--   red), then stamped and, when approved, applied.
-- The checks themselves stay the SQL checks of supplier-edit-checks-spec-he.md. The old
-- functions stay until the site has used the new routes for a week.

-- What check_supplier_change returned, for the api function's check route.
create function private.staff_change_checks(change jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  checks jsonb := private.supplier_change_checks(private.change_supplier(change, false), change);
begin
  return jsonb_build_object('outcome', private.change_outcome(checks), 'checks', checks);
end;
$$;

-- The change a request row stands for, in the shape the checks read.
create function private.request_change(r public.supplier_change_requests)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('supplier_id', r.supplier_id,
    'kind', r.change_kind, 'value', coalesce(r.new_value, ''),
    'contact_kind', r.contact_kind, 'contact_id', r.contact_id, 'reason', r.reason));
$$;

-- As submit_supplier_change: the row the caller sent, with everything the server decides.
create function private.stage_staff_change(r public.supplier_change_requests)
returns public.supplier_change_requests language plpgsql volatile security definer
set search_path = '' as $$
declare
  change jsonb := private.request_change(r);
  s public.suppliers := private.change_supplier(change, true);
  checks jsonb := private.supplier_change_checks(s, change);
  outcome text := private.change_outcome(checks);
  admin boolean := private.is_admin();
begin
  r.reason := nullif(trim(r.reason), '');
  if outcome = 'red' then
    raise exception 'reason:change_blocked' using errcode = '22023';
  end if;
  if (r.reason is not null or r.change_kind = 'rename'
    or (outcome = 'yellow' and (admin or r.change_kind <> 'contact')))
    and private.text_problem(r.reason, 3, 500, 2) is not null then
    raise exception 'reason:change_reason_required' using errcode = '22023';
  end if;
  r.new_value := nullif(trim(r.new_value), '');
  r.old_value := private.change_old_value(s, r.change_kind, r.contact_id);
  r.checks := checks;
  r.outcome := outcome;
  r.status := case when admin then 'approved' when outcome = 'green' then 'applied'
    else 'pending' end;
  r.decided_by := case when admin then auth.uid() end;
  r.decided_at := case when admin then now() end;
  r.decision_note := null;
  r.created_by := auth.uid();
  r.origin := 'staff';
  r.account_id := null;
  return r;
end;
$$;

-- As decide_supplier_change, before the status changes. Returns the row to store.
create function private.decide_staff_change(stored public.supplier_change_requests,
  wanted public.supplier_change_requests)
returns public.supplier_change_requests language plpgsql volatile security definer
set search_path = '' as $$
declare
  change jsonb;
  s public.suppliers;
begin
  if not (private.is_admin() or (stored.change_kind = 'contact'
    and private.has_role(array['editor', 'unit_manager']))) then
    raise exception 'Not authorized' using errcode = '42501';
  elsif stored.created_by = auth.uid() then
    raise exception 'reason:self_approval' using errcode = '42501';
  end if;
  if wanted.status = 'rejected' then
    if private.text_problem(wanted.decision_note, 2, 500, 2) is not null then
      raise exception 'reason:reason_required' using errcode = '22023';
    end if;
  else
    change := private.request_change(stored) - 'reason';
    s := private.change_supplier(change, true);
    if private.change_old_value(s, stored.change_kind, stored.contact_id)
      is distinct from stored.old_value then
      raise exception 'reason:change_outdated' using errcode = 'P0002';
    elsif private.change_outcome(private.supplier_change_checks(s, change)) = 'red' then
      raise exception 'reason:change_blocked' using errcode = '22023';
    end if;
  end if;
  stored.status := wanted.status;
  stored.decided_by := auth.uid();
  stored.decided_at := now();
  stored.decision_note := nullif(trim(wanted.decision_note), '');
  return stored;
end;
$$;

-- Applies a change saved or approved in this transaction, and nothing older, so the function
-- cannot replay a past change.
create function private.apply_staff_change(request uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.supplier_change_requests;
begin
  select * into r from public.supplier_change_requests where id = request;
  if r.status in ('applied', 'approved') and coalesce(r.decided_at, r.created_at) = now() then
    perform private.apply_supplier_change(r);
  end if;
end;
$$;

-- Invoker on purpose: current_user is `authenticated` only for a write the caller sends
-- itself; the old security definer functions run as their owner and pass untouched.
create function private.stage_change_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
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

create function private.apply_change_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and new.status in ('applied', 'approved') then
    perform private.apply_staff_change(new.id);
  end if;
  return null;
end;
$$;

create trigger stage_change before insert or update of status, decision_note
  on public.supplier_change_requests for each row execute function private.stage_change_write();
create trigger apply_change after insert or update of status
  on public.supplier_change_requests for each row execute function private.apply_change_write();

revoke all on function private.staff_change_checks(jsonb),
  private.request_change(public.supplier_change_requests),
  private.stage_staff_change(public.supplier_change_requests),
  private.decide_staff_change(public.supplier_change_requests, public.supplier_change_requests),
  private.apply_staff_change(uuid), private.stage_change_write(), private.apply_change_write()
  from public, anon;
grant execute on function private.staff_change_checks(jsonb),
  private.request_change(public.supplier_change_requests),
  private.stage_staff_change(public.supplier_change_requests),
  private.decide_staff_change(public.supplier_change_requests, public.supplier_change_requests),
  private.apply_staff_change(uuid), private.stage_change_write(), private.apply_change_write()
  to authenticated;

grant insert (supplier_id, change_kind, contact_kind, contact_id, new_value, reason)
  on public.supplier_change_requests to authenticated;
grant update (decision_note) on public.supplier_change_requests to authenticated;
create policy supplier_change_requests_submit on public.supplier_change_requests
  for insert to authenticated
  with check (origin = 'staff' and created_by = (select auth.uid()));
-- Whoever may read a waiting change may try to decide it; stage_change_write says who may.
create policy supplier_change_requests_decide on public.supplier_change_requests
  for update to authenticated
  using (status = 'pending')
  with check (status in ('approved', 'rejected'));
