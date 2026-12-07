-- #454 (part 4b of #410): portal_withdraw_answer moves to the api function (route
-- portal/approaches/withdraw). Withdrawing is an update of withdrawn_at on the caller's own
-- supplier's portal answer; the rules sit in a BEFORE UPDATE trigger, an update policy and a
-- column grant, so a direct update meets them too. The old function stays until the site
-- has switched.

-- Invoker on purpose, like stage_response_write: only a write the caller sends itself is
-- checked. The approach must be open (locked, so a withdraw and an answer do not race),
-- and an answer is withdrawn once.
create function private.stage_response_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  perform private.portal_lock_approach(old.approach_id::text);
  if old.withdrawn_at is not null then
    raise exception 'reason:already_decided' using errcode = 'P0002';
  end if;
  if new.withdrawn_at is null then
    raise exception 'An answer is only withdrawn, never restored' using errcode = '42501';
  end if;
  new.withdrawn_at := now();
  return new;
end;
$$;

create trigger stage_response_update before update on public.approach_responses
  for each row execute function private.stage_response_update();

grant update (withdrawn_at) on public.approach_responses to authenticated;
create policy approach_responses_portal_withdraw on public.approach_responses for update
  to authenticated
  using (source = 'portal' and (select private.my_approach_supplier(approach_id)) is not null)
  with check (source = 'portal' and (select private.my_approach_supplier(approach_id)) is not null);

revoke all on function private.stage_response_update() from public, anon;
