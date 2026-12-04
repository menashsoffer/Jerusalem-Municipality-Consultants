-- invite_supplier_account, decide_supplier_account and revoke_supplier_account move to the api
-- function (#339, server-layer guide section 3.6). The caller now inserts an invite and decides
-- a link as itself, so what those functions guarded moves to the tables:
-- - an invite is checked and stamped by a trigger (role, active supplier, an email the supplier
--   has, lower case, author);
-- - a link moves only from waiting to approved or rejected, or from waiting or active to
--   revoked, only by an admin, with a reason to reject or revoke, and is stamped here.
-- The old functions stay until the site has used the new routes for a week.

-- The address an invite goes to, or the refusal invite_supplier_account gave. Definer because
-- the email check reads contacts through a function the caller may not run.
create function private.check_invite(target uuid, address text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  clean text := lower(trim(coalesce(address, '')));
begin
  if not private.has_role(array['editor', 'unit_manager']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from public.suppliers s where s.id = target
    and s.status = 'active') then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  if not private.supplier_has_email(target, clean) then
    raise exception 'reason:invite_email_unknown' using errcode = '22023';
  end if;
  return clean;
end;
$$;

-- Invoker on purpose: current_user is `authenticated` only for a write the caller sends
-- itself; the old security definer functions run as their owner and pass untouched.
create function private.stage_invite_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.email := private.check_invite(new.supplier_id, new.email);
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

create function private.stage_account_write()
returns trigger language plpgsql set search_path = '' as $$
declare
  note text := nullif(trim(new.decision_note), '');
begin
  if current_user <> 'authenticated' then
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

create trigger stage_invite before insert on public.supplier_invites
  for each row execute function private.stage_invite_write();
create trigger stage_account before update of status, decision_note on public.supplier_accounts
  for each row execute function private.stage_account_write();

revoke all on function private.check_invite(uuid, text), private.stage_invite_write(),
  private.stage_account_write() from public, anon;
grant execute on function private.check_invite(uuid, text), private.stage_invite_write(),
  private.stage_account_write() to authenticated;

grant insert (supplier_id, email) on public.supplier_invites to authenticated;
-- created_by is stamped by the trigger, which runs before this check.
create policy supplier_invites_insert on public.supplier_invites for insert to authenticated
  with check ((select private.has_role(array['editor', 'unit_manager']))
    and created_by = (select auth.uid()));

grant update (status, decision_note) on public.supplier_accounts to authenticated;
-- Only an admin decides, and only a link that waits or is active; the trigger says how.
create policy supplier_accounts_decide on public.supplier_accounts for update to authenticated
  using ((select private.is_admin()) and status in ('pending', 'active'))
  with check (status in ('active', 'rejected', 'revoked'));
