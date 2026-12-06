-- apply_import_batch moves to the api function (#398). The route finds the decided rows and
-- calls this helper once per row. Promotion writes suppliers, names, contacts and memberships
-- through private.apply_excel_row, which is not exposed, so it stays behind this definer: it
-- checks the caller itself, and runs the row in its own subtransaction (the exception block),
-- so a row that fails records its reason and leaves the others alone.

create function public.promote_import_row(row_id bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from public.import_rows r
    join public.import_batches b on b.id = r.batch_id
    where r.id = row_id and b.script_name = 'excel_import' and r.status = 'pending'
      and r.decision in ('new', 'link')) then
    raise exception 'reason:import_row_invalid' using errcode = '22023';
  end if;
  begin
    perform private.apply_excel_row(row_id);
    return true;
  exception when others then
    -- A known refusal keeps its reason; anything else is stored as an unexpected failure
    -- with its SQL state, so the screen never shows raw database text.
    update public.import_rows set error = case when sqlerrm ~ '^reason:[a-z_]+$' then sqlerrm
      else 'reason:import_row_failed:' || sqlstate end where id = row_id;
    return false;
  end;
end;
$$;
revoke all on function public.promote_import_row(bigint) from public, anon, authenticated;
grant execute on function public.promote_import_row(bigint) to authenticated;
