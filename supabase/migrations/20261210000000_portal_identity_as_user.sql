-- #407: portal_me, portal_find_supplier, portal_request_link and portal_accept_invite move to
-- the api function (routes portal/me, find-supplier, link-request, invites/accept), which runs
-- as the caller (server-layer guide, section 3.6).
-- - Reads of other tables' rows (supplier names, identifiers, invites by email) stay in
--   self-checking security definer helpers: a policy cannot expose them safely.
-- - The rules of portal_request_link move to the table: a before-insert trigger decides user,
--   role, status and method, a column grant lets the caller send only the supplier and the
--   proof, and a policy ties the row to the caller. A direct insert meets the same rules.
-- The old portal_* functions stay until the site has switched.

-- Every helper checks the caller itself (a signed-in, non-anonymous person with an email), so
-- calling it directly gives nothing the route would not.
create function private.portal_me_read()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_portal_caller();
  return jsonb_build_object(
    'email', private.jwt_email(),
    'person', (select to_jsonb(p) - 'created_by' - 'created_at' - 'updated_at'
      from public.portal_people p where p.user_id = auth.uid()),
    'accounts', private.portal_accounts(),
    'invites', private.portal_invites());
end;
$$;

create function private.portal_find(scheme text, value text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_portal_caller();
  if scheme not in ('company', 'nonprofit') or value !~ '^[0-9]{9}$'
    or not private.valid_check_digit(value) then
    raise exception 'reason:identifier_invalid' using errcode = '22023';
  end if;
  if not private.take_quota('portal_link', 10, interval '1 hour') then
    raise exception 'reason:too_many_attempts' using errcode = '54000';
  end if;
  return (select jsonb_build_object('supplier_id', s.id, 'name', s.display_name)
    from public.supplier_identifiers i join public.suppliers s on s.id = i.supplier_id
    where i.scheme = portal_find.scheme and i.value = portal_find.value
      and i.review_status <> 'rejected' and s.status = 'active'
    order by s.created_at limit 1);
end;
$$;

create function private.portal_accept(invite_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  invite public.supplier_invites;
  linked uuid;
begin
  perform private.require_portal_caller();
  select * into invite from public.supplier_invites i
  where i.id = invite_id and i.email = private.jwt_email() and i.accepted_at is null
    and i.expires_at > now() for update;
  if invite.id is null then
    raise exception 'reason:invite_unavailable' using errcode = 'P0002';
  end if;
  select a.id into linked from public.supplier_accounts a where a.user_id = auth.uid()
    and a.supplier_id = invite.supplier_id and a.status in ('pending', 'active');
  if linked is null then
    perform private.portal_link_target(invite.supplier_id);
    insert into public.supplier_accounts (user_id, supplier_id, role, status, method,
      decided_at, decided_by)
    values (auth.uid(), invite.supplier_id, invite.role, 'active', 'invite', now(),
      invite.created_by)
    returning id into linked;
  else
    update public.supplier_accounts set status = 'active', decided_at = now(),
      decided_by = invite.created_by where id = linked and status = 'pending';
  end if;
  update public.supplier_invites set accepted_at = now(), account_id = linked
    where id = invite.id;
  return jsonb_build_object('account_id', linked, 'status', 'active');
end;
$$;

-- What portal_request_link decided for a link request: the quota, the checks on the supplier,
-- and whether the sign-in email matches (link at once) or a proof file is needed. Only the
-- insert trigger below may call it.
create function private.link_request_plan(target uuid, proof_in text)
returns table (status text, method text, proof_path text, decided_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare
  proof text := nullif(trim(proof_in), '');
  matched boolean;
begin
  if pg_trigger_depth() = 0 then
    raise exception 'Only a link request may call this' using errcode = '42501';
  end if;
  perform private.require_portal_caller();
  if not private.take_quota('portal_link', 10, interval '1 hour') then
    raise exception 'reason:too_many_attempts' using errcode = '54000';
  end if;
  perform private.portal_link_target(target);
  matched := private.supplier_has_email(target, private.jwt_email());
  if not matched and (proof is null or not exists (select 1 from storage.objects o
    where o.bucket_id = 'supplier-documents' and o.name = proof
      and o.name like 'link-proofs/' || auth.uid()::text || '/%')) then
    raise exception 'reason:proof_required' using errcode = '22023';
  end if;
  return query select case when matched then 'active' else 'pending' end,
    case when matched then 'email_match' else 'document' end,
    case when matched then null else proof end,
    case when matched then now() end;
end;
$$;

-- Invoker on purpose: current_user is `authenticated` only for an insert the caller sends
-- itself; the definer functions (portal_accept_invite, staff) run as their owner and pass.
create function private.stage_link_request()
returns trigger language plpgsql set search_path = '' as $$
declare
  plan record;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  select * into plan from private.link_request_plan(new.supplier_id, new.proof_path);
  new.user_id := auth.uid();
  new.role := 'owner';
  new.status := plan.status;
  new.method := plan.method;
  new.proof_path := plan.proof_path;
  new.decided_at := plan.decided_at;
  new.decided_by := null;
  new.decision_note := null;
  new.created_by := auth.uid();
  return new;
end;
$$;

create trigger stage_link_request before insert on public.supplier_accounts
  for each row execute function private.stage_link_request();

-- The caller sends only the supplier and the proof; the trigger fills in the rest.
grant insert (supplier_id, proof_path) on public.supplier_accounts to authenticated;
create policy supplier_accounts_request_link on public.supplier_accounts for insert
  to authenticated
  with check (user_id = (select auth.uid()) and role = 'owner'
    and ((status = 'active' and method = 'email_match')
      or (status = 'pending' and method = 'document')));

revoke all on function private.portal_me_read(), private.portal_find(text, text),
  private.portal_accept(uuid), private.link_request_plan(uuid, text),
  private.stage_link_request() from public, anon;
grant execute on function private.portal_me_read(), private.portal_find(text, text),
  private.portal_accept(uuid), private.link_request_plan(uuid, text),
  private.stage_link_request() to authenticated;
