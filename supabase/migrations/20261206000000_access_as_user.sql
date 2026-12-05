-- decide_profile, grant_role, revoke_role, decide_access_change and cancel_access_change move to
-- the api function (#341, server-layer guide section 3.6). The caller now writes the profile,
-- the role grant and the change request as itself, so what those functions guarded moves to the
-- tables: policies say whose rows a user may touch, column grants say which columns, and
-- invoker triggers (current_user = 'authenticated') apply the rules and stamp the decision.
-- The old functions run as their owner and pass those triggers untouched; they stay until the
-- site has used the new routes for a week.

-- 1. Role grants: an admin grants and revokes any role; a unit manager grants and revokes only
-- viewer or editor in a unit they manage.
create function private.may_grant(wanted text, target_unit uuid)
returns boolean language sql stable set search_path = '' as $$
  select private.is_admin() or (wanted in ('viewer', 'editor') and private.manages_unit(target_unit));
$$;

create function private.stage_grant_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if not private.may_grant(new.role, new.unit_id) then
    raise exception 'Not authorized to grant this role' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles where user_id = new.user_id and status = 'active'
  ) then
    raise exception 'reason:no_active_profile' using errcode = '22023';
  end if;
  return new;
end;
$$;

create function private.stage_grant_revoke()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if old.revoked_at is not null or new.revoked_at is null
    or not private.may_grant(old.role, old.unit_id) then
    raise exception 'Grant not found or not authorized' using errcode = '42501';
  end if;
  if old.role = 'admin' and not exists (
    select 1 from public.role_grants
    where role = 'admin' and revoked_at is null and id <> old.id
  ) then
    raise exception 'reason:last_admin' using errcode = '22023';
  end if;
  new.revoked_at := now();
  return new;
end;
$$;

create trigger stage_grant_insert before insert on public.role_grants
  for each row execute function private.stage_grant_insert();
create trigger stage_grant_revoke before update of revoked_at on public.role_grants
  for each row execute function private.stage_grant_revoke();

grant insert (user_id, role, unit_id), update (revoked_at) on public.role_grants to authenticated;
create policy role_grants_insert on public.role_grants for insert to authenticated
  with check ((select private.may_grant(role, unit_id)));
create policy role_grants_revoke on public.role_grants for update to authenticated
  using (revoked_at is null and (select private.may_grant(role, unit_id)))
  with check (revoked_at is not null);

-- 2. Profiles: only a waiting profile is decided, by an admin or the manager of its unit.
create function private.stage_profile_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending' or new.status not in ('active', 'rejected')
      or not (private.is_admin() or private.manages_unit(old.unit_id)) then
      raise exception 'Request not found or not authorized' using errcode = '42501';
    end if;
    new.reviewed_at := now();
    new.reviewed_by := auth.uid();
  elsif new.review_note is distinct from old.review_note then
    raise exception 'A review note comes only with a decision' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger stage_decision before update of status, review_note on public.profiles
  for each row execute function private.stage_profile_decision();

grant update (status, review_note) on public.profiles to authenticated;
-- The note rule is the existing check_rules trigger (private.check_review_note).
create policy profiles_decide on public.profiles for update to authenticated
  using (status = 'pending' and ((select private.is_admin()) or private.manages_unit(unit_id)))
  with check (status in ('active', 'rejected'));

-- 3. Change requests. Applies an approved request for a caller who may decide it. Definer
-- because it writes grants and profiles the caller has no right to write; it is executable by
-- authenticated, so it runs only inside the trigger, reads the stored request itself and checks
-- the caller (a forged row would otherwise stand in for a real request).
create function private.apply_change_for_caller(request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  request public.access_change_requests;
begin
  -- Only from the stage_access_change trigger: a direct call would apply a change while the
  -- request stays pending, with no decision, stamp or note rule.
  if pg_trigger_depth() = 0 then
    raise exception 'Request not found or not authorized' using errcode = '42501';
  end if;
  select * into request from public.access_change_requests
  where id = request_id and status = 'pending' for update;
  if not found or not private.may_decide_change(request) then
    raise exception 'Request not found or not authorized' using errcode = '42501';
  end if;
  perform private.apply_access_change(request);
end;
$$;

-- Deciding follows decide_access_change: note rule, then the change is applied. Cancelling
-- follows cancel_access_change. Both only from pending.
create function private.stage_access_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if old.status <> 'pending' or new.status not in ('approved', 'rejected', 'cancelled') then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  if new.status = 'cancelled' then
    if old.user_id <> auth.uid() then
      raise exception 'Request not found' using errcode = '42501';
    end if;
    new.decision_note := old.decision_note;
    new.updated_at := now();
    return new;
  end if;
  if not private.may_decide_change(old) then
    raise exception 'Request not found or not authorized' using errcode = '42501';
  end if;
  if new.status = 'rejected' or coalesce(new.decision_note, '') <> '' then
    perform private.raise_rule(private.rule_problem('decision_note', new.decision_note));
  end if;
  if new.status = 'approved' then
    perform private.apply_change_for_caller(old.id);
  end if;
  new.decided_at := now();
  new.decided_by := auth.uid();
  new.decision_note := nullif(trim(new.decision_note), '');
  new.updated_at := now();
  return new;
end;
$$;

create trigger stage_change before update of status, decision_note
  on public.access_change_requests
  for each row execute function private.stage_access_change();

revoke all on function private.may_grant(text, uuid), private.stage_grant_insert(),
  private.stage_grant_revoke(), private.stage_profile_decision(),
  private.apply_change_for_caller(uuid), private.stage_access_change() from public, anon;
grant execute on function private.may_grant(text, uuid), private.stage_grant_insert(),
  private.stage_grant_revoke(), private.stage_profile_decision(),
  private.apply_change_for_caller(uuid), private.stage_access_change() to authenticated;

grant update (status, decision_note) on public.access_change_requests to authenticated;
-- A decider changes a waiting request to approved or rejected; its author may only cancel it.
create policy access_change_requests_decide on public.access_change_requests
  for update to authenticated
  using (status = 'pending' and private.may_decide_change(access_change_requests))
  with check (status in ('approved', 'rejected'));
create policy access_change_requests_cancel on public.access_change_requests
  for update to authenticated
  using (status = 'pending' and user_id = (select auth.uid()))
  with check (status = 'cancelled');
