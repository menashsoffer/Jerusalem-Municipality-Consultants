-- A supplier cancels its own waiting proposal through POST /api/portal/changes/cancel (#338),
-- the last site call to public.cancel_supplier_change. A supplier cannot read
-- supplier_change_requests (the read policy hides supplier proposals), so a plain update as the
-- caller finds no row; this helper does the one update and checks the caller itself: only a
-- waiting proposal the caller made through the supplier area. Staff cancel their own changes
-- through /api/suppliers/cancel-change (policy supplier_change_requests_cancel).
create function private.portal_cancel_change(request uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.supplier_change_requests set status = 'cancelled'
  where id = request and status = 'pending' and origin = 'supplier'
    and created_by = (select auth.uid());
  return found;
end;
$$;

revoke all on function private.portal_cancel_change(uuid) from public, anon;
grant execute on function private.portal_cancel_change(uuid) to authenticated;
