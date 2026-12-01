-- set_supplier_status and the staff side of cancel_supplier_change move to the api function
-- (#338, server-layer guide). The caller now writes as itself, so the rules those
-- functions checked move here, where a direct write meets them too:
-- - only an admin changes whether a supplier is active, and only to active or inactive;
-- - a person cancels only their own waiting staff change. A supplier's proposal is still
--   cancelled through cancel_supplier_change until the supplier area moves (#340).
-- The old functions stay until the site has used the new routes for a week.

-- Invoker on purpose: current_user is `authenticated` only for a write the caller sends
-- itself; a security definer function (merge, imports) runs as its owner and passes.
create function private.check_status_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Only an admin changes a supplier status' using errcode = '42501';
  end if;
  if new.status not in ('active', 'inactive') then
    raise exception 'A supplier is set only to active or inactive' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.check_status_change() from public, anon;
grant execute on function private.check_status_change() to authenticated;
-- Named to sort before check_rules, so a caller who may not change the status hears that
-- first, not which content rule the new values break.
create trigger check_admin_status
  before update of status, status_reason, status_source, status_changed_on on public.suppliers
  for each row execute function private.check_status_change();

grant update (status, status_reason, status_source, status_changed_on)
  on public.suppliers to authenticated;

grant update (status) on public.supplier_change_requests to authenticated;
create policy supplier_change_requests_cancel on public.supplier_change_requests
  for update to authenticated
  using (status = 'pending' and origin = 'staff' and created_by = (select auth.uid()))
  with check (status = 'cancelled' and origin = 'staff' and created_by = (select auth.uid()));
