-- #409: portal_members, portal_invite_member, portal_cancel_invite and portal_remove_member
-- move to the api function (routes portal/members, members/invite, members/cancel-invite,
-- members/remove), which runs as the caller (server-layer guide, section 3.6).
-- - The list reads emails (auth.users) and names (portal_people) that an owner cannot read
--   through RLS, so it stays in a helper that checks the caller is an owner of the supplier.
-- - The rules of the three writes move to the tables: owner policies, column grants and the
--   stage_invite and stage_account triggers (role, address, daily quota, cancel as expiry,
--   revoke with the fixed note, the last owner). A direct write meets the same rules.
-- - Staff invites and admin decisions keep their paths: the triggers branch on who writes.
-- The old portal_* functions stay until the site has switched.

-- The people linked to the supplier and its open invites; only an owner of it may call.
create function private.portal_members_read(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_portal_owner(target);
  return jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', a.id,
        'first_name', p.first_name, 'last_name', p.last_name, 'job_title', p.job_title,
        'email', u.email, 'role', a.role, 'method', a.method, 'created_at', a.created_at,
        'is_me', a.user_id = auth.uid()) order by a.role desc, a.created_at)
      from public.supplier_accounts a
      left join public.portal_people p on p.user_id = a.user_id
      left join auth.users u on u.id = a.user_id
      where a.supplier_id = target and a.status = 'active'), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email,
        'role', i.role, 'expires_at', i.expires_at) order by i.created_at)
      from public.supplier_invites i
      where i.supplier_id = target and i.accepted_at is null
        and i.expires_at > now()), '[]'::jsonb));
end;
$$;

-- The supplier of an open invite (null when there is none), or 42501 when the caller is not an
-- owner of it: the old function answered "missing" before "not allowed", and so does the route.
create function private.portal_invite_supplier(invite uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  target uuid;
begin
  select i.supplier_id into target from public.supplier_invites i
  where i.id = invite and i.accepted_at is null and i.expires_at > now();
  if target is not null then
    perform private.require_portal_owner(target);
  end if;
  return target;
end;
$$;

-- The supplier of an active account (null when there is none); 42501 for a non-owner.
create function private.portal_account_supplier(account uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  target uuid;
begin
  select a.supplier_id into target from public.supplier_accounts a
  where a.id = account and a.status = 'active';
  if target is not null then
    perform private.require_portal_owner(target);
  end if;
  return target;
end;
$$;

-- Invoker on purpose, as before: current_user is `authenticated` only for a write the caller
-- sends itself. Staff keep the staff rules; anyone else must be an owner of the supplier.
create or replace function private.stage_invite_write()
returns trigger language plpgsql set search_path = '' as $$
declare
  address text := lower(trim(coalesce(new.email, '')));
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if private.has_role(array['editor', 'unit_manager']) then
    new.email := private.check_invite(new.supplier_id, new.email);
    -- The role column is open for owners now; staff still always invite an owner.
    new.role := 'owner';
    new.created_by := auth.uid();
    return new;
  end if;
  perform private.require_portal_owner(new.supplier_id);
  if coalesce(new.role, '') not in ('owner', 'member') then
    raise exception 'reason:bad_choice' using errcode = '22023';
  end if;
  if address !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(address) > 254 then
    raise exception 'Invalid email' using errcode = '22023';
  end if;
  if not private.take_quota('portal_invite', 20, interval '1 day') then
    raise exception 'reason:too_many_attempts' using errcode = '54000';
  end if;
  new.email := address;
  new.created_by := auth.uid();
  return new;
end;
$$;

-- An owner changes the role of an open invite or withdraws it (it expires now).
create function private.stage_invite_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  perform private.require_portal_owner(old.supplier_id);
  if coalesce(new.role, '') not in ('owner', 'member') then
    raise exception 'reason:bad_choice' using errcode = '22023';
  end if;
  if new.expires_at is distinct from old.expires_at then
    new.expires_at := now();
  end if;
  return new;
end;
$$;

create trigger stage_invite_update before update of role, expires_at on public.supplier_invites
  for each row execute function private.stage_invite_update();

create or replace function private.stage_account_write()
returns trigger language plpgsql set search_path = '' as $$
declare
  note text := nullif(trim(new.decision_note), '');
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if not private.is_admin() then
    -- An owner removes a colleague, or themselves, but never the last active owner.
    perform private.require_portal_owner(old.supplier_id);
    if not (old.status = 'active' and new.status = 'revoked') then
      raise exception 'An owner may only remove an active person' using errcode = '42501';
    end if;
    -- Lock the supplier's owners, so two owners removing each other cannot both succeed.
    perform 1 from public.supplier_accounts a where a.supplier_id = old.supplier_id
      and a.role = 'owner' and a.status = 'active' for update;
    if old.role = 'owner' and not exists (select 1 from public.supplier_accounts a
      where a.supplier_id = old.supplier_id and a.role = 'owner' and a.status = 'active'
        and a.id <> old.id) then
      raise exception 'Last owner' using errcode = '22023';
    end if;
    new.decided_by := auth.uid();
    new.decided_at := now();
    new.decision_note := 'הוסר בידי מורשה של הספק';
    return new;
  end if;
  if not (old.status = 'pending' and new.status in ('active', 'rejected')
    or old.status in ('pending', 'active') and new.status = 'revoked') then
    raise exception 'A link moves only from waiting to decided, or to revoked'
      using errcode = '42501';
  end if;
  if new.status <> 'active' and length(coalesce(note, '')) < 2 then
    raise exception 'reason:reason_required' using errcode = '22023';
  end if;
  new.decided_by := auth.uid();
  new.decided_at := now();
  new.decision_note := note;
  return new;
end;
$$;

-- The policies below ask for the caller's own role; it reads only rows of the caller.
grant execute on function private.portal_role(uuid) to authenticated;

-- Owner policies: an owner sees and changes only the invites and accounts of their supplier.
grant insert (role), update (role, expires_at) on public.supplier_invites to authenticated;
create policy supplier_invites_owner_read on public.supplier_invites for select
  to authenticated using ((select private.portal_role(supplier_id)) = 'owner');
create policy supplier_invites_owner_insert on public.supplier_invites for insert
  to authenticated
  with check ((select private.portal_role(supplier_id)) = 'owner'
    and created_by = (select auth.uid()));
create policy supplier_invites_owner_update on public.supplier_invites for update
  to authenticated
  using ((select private.portal_role(supplier_id)) = 'owner' and accepted_at is null
    and expires_at > now())
  with check ((select private.portal_role(supplier_id)) = 'owner');

create policy supplier_accounts_owner_read on public.supplier_accounts for select
  to authenticated using ((select private.portal_role(supplier_id)) = 'owner');
create policy supplier_accounts_owner_remove on public.supplier_accounts for update
  to authenticated
  using ((select private.portal_role(supplier_id)) = 'owner' and status = 'active')
  with check (status = 'revoked');

revoke all on function private.portal_members_read(uuid), private.portal_invite_supplier(uuid),
  private.portal_account_supplier(uuid), private.stage_invite_update()
  from public, anon;
grant execute on function private.portal_members_read(uuid), private.portal_invite_supplier(uuid),
  private.portal_account_supplier(uuid), private.stage_invite_update() to authenticated;
