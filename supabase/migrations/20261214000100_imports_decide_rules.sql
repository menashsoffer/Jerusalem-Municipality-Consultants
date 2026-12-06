-- decide_import_rows moves to the api function (#398). An admin may now update the decision
-- columns of an Excel row; the trigger holds the rules the function checked: a known decision,
-- safe edited values, a link (and only a link) with an active target, a skip with a note of two
-- characters or more, and no change to a row that was decided already. It stamps who decided.
-- Rows of other batches keep their current rules.

grant update (decision, target_supplier_id, edited) on public.import_rows to authenticated;

-- Invoker on purpose (see check_excel_document): a security definer caller passes untouched.
create function private.check_excel_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' or not exists (
    select 1 from public.import_batches b
    where b.id = new.batch_id and b.script_name = 'excel_import') then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if new.decision is null or new.decision not in ('new', 'link', 'hold')
    or new.status not in ('pending', 'rejected')
    or (new.edited is not null and not private.excel_edited_ok(new.edited))
    or ((new.decision = 'link') <> (new.target_supplier_id is not null))
    or (new.target_supplier_id is not null and not exists (
      select 1 from public.suppliers s
      where s.id = new.target_supplier_id and s.status = 'active'))
    or (new.status = 'rejected'
      and (new.decision <> 'hold' or length(trim(coalesce(new.reviewer_note, ''))) < 2))
    or (new.status = 'pending' and new.reviewer_note is not null) then
    raise exception 'reason:import_decision_invalid' using errcode = '22023';
  end if;
  if old.status <> 'pending' then
    raise exception 'reason:already_decided' using errcode = '22023';
  end if;
  new.error := null;
  new.decided_by := auth.uid();
  new.decided_at := now();
  return new;
end;
$$;
revoke all on function private.check_excel_decision() from public, anon;
grant execute on function private.check_excel_decision() to authenticated;
-- Named to run before the audit and timestamp triggers.
create trigger check_excel_decision
  before update of status, decision, target_supplier_id, edited, reviewer_note
  on public.import_rows
  for each row execute function private.check_excel_decision();
