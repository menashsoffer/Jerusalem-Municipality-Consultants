-- decide_category_request moves to the api function (#379). The rules the function checked
-- inside security definer move here, where a direct write meets them too: only an admin
-- decides, only a pending request, to approved, rejected or linked; a rejection keeps a
-- reason of two characters or more; a link points at an active category; an approval points
-- at the category made from the request. categories already lets an admin insert.
-- The old function stays until the site has used the new route for a week.

-- Invoker on purpose (see check_status_change): a security definer caller passes.
-- Named to sort before check_rules, so these refusals come before the note content rule.
create function private.check_category_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Only an admin decides category requests' using errcode = '42501';
  end if;
  if old.status <> 'pending' then
    raise exception 'reason:already_decided' using errcode = 'P0002';
  end if;
  if new.status = 'rejected' and length(btrim(coalesce(new.decision_note, ''))) < 2 then
    raise exception 'reason:reason_required' using errcode = '22023';
  end if;
  if new.status = 'linked' and not exists (
    select 1 from public.categories where id = new.resolved_category_id and active
  ) then
    raise exception 'reason:choose_active_category' using errcode = '22023';
  end if;
  if new.status = 'approved' and not exists (
    select 1 from public.categories c
    where c.id = new.resolved_category_id and c.name = old.proposed_name
      and c.parent_id is not distinct from old.parent_id
  ) then
    raise exception 'An approved request needs its category' using errcode = '22023';
  end if;
  if new.status = 'rejected' and new.resolved_category_id is not null then
    raise exception 'A rejected request has no category' using errcode = '22023';
  end if;
  new.decided_at := now();
  new.decided_by := auth.uid();
  return new;
end;
$$;
revoke all on function private.check_category_decision() from public, anon;
grant execute on function private.check_category_decision() to authenticated;
create trigger check_category_decision
  before update of status, decided_by, decided_at, decision_note, resolved_category_id
  on public.category_requests
  for each row execute function private.check_category_decision();

grant update (status, decided_by, decided_at, decision_note, resolved_category_id)
  on public.category_requests to authenticated;
create policy category_requests_decide on public.category_requests
  for update to authenticated
  using ((select private.is_admin()) and status = 'pending')
  with check (status in ('approved', 'rejected', 'linked'));
