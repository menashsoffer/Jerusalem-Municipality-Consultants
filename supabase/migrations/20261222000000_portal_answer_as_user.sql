-- #454 (part 4b of #410): portal_answer_approach moves to the api function (route
-- portal/approaches/answer), which runs as the caller (server-layer guide, section 3.6).
-- The rules the security definer function kept move to approach_responses, so a direct
-- insert meets them too: a BEFORE INSERT trigger (invoker, active only for a write the
-- signed-in user sends itself), an insert policy and column grants.
-- approach_responses stays closed to every read of a sealed offer: the select grant below
-- leaves out offer_amount, offer_includes_vat, note and file_path for everyone, so staff
-- and other suppliers cannot read an amount before the deadline. The supplier's own
-- re-read of its answer goes through private.portal_response_read.
-- The old public.portal_answer_approach stays until the site has switched.

-- The supplier of an approach, but only when the caller is linked to it; null for everyone
-- else, so the policies below leak nothing about other suppliers' approaches.
create function private.my_approach_supplier(approach uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select a.supplier_id from public.supplier_approaches a
  where a.id = approach and private.portal_role(a.supplier_id) is not null
$$;

-- The approach a linked supplier may answer now, locked; otherwise the refusal it deserves.
-- Like portal_open_approach, but the caller is checked before the row is locked, so a person
-- who is not linked cannot hold a lock on another supplier's approach.
create function private.portal_lock_approach(approach text)
returns public.supplier_approaches language plpgsql volatile security definer
set search_path = '' as $$
declare
  target public.supplier_approaches;
begin
  perform private.require_portal_caller();
  if coalesce(approach, '') ~ '^[0-9a-f-]{36}$' then
    select * into target from public.supplier_approaches a where a.id = approach::uuid;
  end if;
  if target.id is null or private.portal_role(target.supplier_id) is null
    or target.respond_by is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  select * into target from public.supplier_approaches a where a.id = target.id for update;
  if not private.approach_sealed(target) or private.request_closed(target.request_id) then
    raise exception 'reason:approach_closed' using errcode = '22023';
  end if;
  return target;
end;
$$;

-- Invoker on purpose: current_user is `authenticated` only for a write the caller sends
-- itself. Staff recording (save_answer, security definer) keeps its own path.
create function private.stage_response_write()
returns trigger language plpgsql set search_path = '' as $$
declare
  target public.supplier_approaches;
  item public.approach_responses;
begin
  -- A staff answer (source 'staff') is a write of its own: the staff insert policy of
  -- 20261129200000 decides it, and a portal person cannot pass that policy. A row that says
  -- 'portal' from someone not linked to the supplier meets no insert policy either, so the
  -- row-level security refusal of that migration stands. Every other row is a portal answer
  -- and gets the rules below (the route sends no source).
  if current_user <> 'authenticated' or coalesce(new.source, '') = 'staff'
    or (new.source = 'portal' and private.my_approach_supplier(new.approach_id) is null) then
    return new;
  end if;
  target := private.portal_lock_approach(new.approach_id::text);
  if not private.take_quota('portal_answer', 30, interval '1 day') then
    raise exception 'reason:too_many_attempts' using errcode = '54000';
  end if;
  item := private.answer_fields(target, jsonb_build_object('answer', new.answer,
    'offer_amount', new.offer_amount, 'offer_includes_vat', new.offer_includes_vat,
    'decline_reason', new.decline_reason, 'note', new.note, 'file_path', new.file_path), true);
  if exists (select 1 from public.approach_responses x
    where x.approach_id = target.id and x.withdrawn_at is null) then
    raise exception 'reason:approach_answered' using errcode = '23505';
  end if;
  new.answer := item.answer;
  new.offer_amount := item.offer_amount;
  new.offer_includes_vat := item.offer_includes_vat;
  new.decline_reason := item.decline_reason;
  new.note := item.note;
  new.file_path := item.file_path;
  new.source := 'portal';
  new.received_on := null;
  new.withdrawn_at := null;
  new.created_by := auth.uid();
  new.account_id := (select a.id from public.supplier_accounts a
    where a.user_id = auth.uid() and a.supplier_id = target.supplier_id
      and a.status = 'active');
  return new;
end;
$$;

create trigger stage_response_write before insert on public.approach_responses
  for each row execute function private.stage_response_write();

-- The saved answer of the caller's own supplier, as the old function returned it.
create function private.portal_response_read(response uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  found public.approach_responses;
begin
  select * into found from public.approach_responses x where x.id = response;
  if found.id is null or private.my_approach_supplier(found.approach_id) is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  return private.response_json(found);
end;
$$;

-- A linked person writes and sees only the answers to their own supplier's approaches. The
-- select grant has no amount, VAT flag, note or file column, for anyone.
grant select (id, approach_id, source, withdrawn_at, answer) on public.approach_responses
  to authenticated;
grant insert (approach_id, answer, offer_amount, offer_includes_vat, decline_reason, note,
  file_path) on public.approach_responses to authenticated;
create policy approach_responses_portal_read on public.approach_responses for select
  to authenticated using ((select private.my_approach_supplier(approach_id)) is not null);
create policy approach_responses_portal_insert on public.approach_responses for insert
  to authenticated
  with check (source = 'portal' and (select private.my_approach_supplier(approach_id)) is not null);

-- The checks above run as the caller (answer_fields reads storage under the caller's own
-- policies), so the caller needs execute on the helpers; each checks who is calling.
grant execute on function private.answer_fields(public.supplier_approaches, jsonb, boolean)
  to authenticated;
revoke all on function private.my_approach_supplier(uuid), private.portal_lock_approach(text),
  private.portal_response_read(uuid), private.stage_response_write() from public, anon;
grant execute on function private.my_approach_supplier(uuid), private.portal_lock_approach(text),
  private.portal_response_read(uuid) to authenticated;
