-- decide_identifier_candidate and decide_threshold_proposal move to the api function (#379,
-- server-layer guide). The caller now writes as itself, so the rules those functions checked
-- inside security definer move here, where a direct write meets them too:
-- - only an admin decides, and only a pending row, to one of the final statuses;
-- - a rejected threshold proposal keeps a reason (rule decision_note);
-- - an accepted candidate points at the identifier made from it; an approved proposal
--   points at the threshold made from it.
-- The old functions stay until the site has used the new routes for a week.
-- supplier_identifiers needs no new policy: its insert policy already lets an admin add a row.

-- Invoker on purpose: current_user is `authenticated` only for a write the caller sends
-- itself; the old security definer functions and imports run as their owner and pass.
create function private.check_candidate_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Only an admin decides identifier candidates' using errcode = '42501';
  end if;
  if old.status <> 'pending' then
    raise exception 'reason:already_decided' using errcode = 'P0002';
  end if;
  if new.status = 'accepted' and not exists (
    select 1 from public.supplier_identifiers i
    where i.id = new.identifier_id and i.supplier_id = old.supplier_id
      and i.scheme = old.scheme and i.value = old.value
  ) then
    raise exception 'An accepted candidate needs its identifier' using errcode = '42501';
  end if;
  if new.status = 'dismissed' and new.identifier_id is not null then
    raise exception 'A dismissed candidate has no identifier' using errcode = '42501';
  end if;
  new.decided_at := now();
  new.decided_by := auth.uid();
  return new;
end;
$$;
revoke all on function private.check_candidate_decision() from public, anon;
grant execute on function private.check_candidate_decision() to authenticated;
create trigger check_decision
  before update of status, decided_at, decided_by, identifier_id on public.identifier_candidates
  for each row execute function private.check_candidate_decision();

grant update (status, decided_at, decided_by, identifier_id)
  on public.identifier_candidates to authenticated;
create policy identifier_candidates_decide on public.identifier_candidates
  for update to authenticated
  using ((select private.is_admin()) and status = 'pending')
  with check (status in ('accepted', 'dismissed'));

-- Accepting copies the registry details of the candidate to the identifier. Since 20261122160000
-- a signed-in user cannot write those columns, so a browser cannot forge a registry result.
-- They are writable again on insert only, and only with the values of a pending candidate of
-- the same supplier and number (which only an admin reads).
create function private.check_identifier_registry()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.registrar_name is null and new.registrar_status is null and new.checked_at is null then
    return new;
  end if;
  if not exists (
    select 1 from public.identifier_candidates c
    where c.status = 'pending' and c.supplier_id = new.supplier_id and c.scheme = new.scheme
      and c.value = new.value and c.registrar_name is not distinct from new.registrar_name
      and c.registrar_status is not distinct from new.registrar_status
      and c.found_at is not distinct from new.checked_at
  ) then
    raise exception 'Registry details come only from a pending candidate' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.check_identifier_registry() from public, anon;
grant execute on function private.check_identifier_registry() to authenticated;
create trigger check_registry before insert on public.supplier_identifiers
  for each row execute function private.check_identifier_registry();
grant insert (registrar_name, registrar_status, checked_at)
  on public.supplier_identifiers to authenticated;

-- Thresholds: an admin adds the row of an approved proposal, as an unofficial row that
-- ends on the last day of the month and matches a pending proposal.
grant insert (valid_from, valid_until, no_tender_max, zuta4_max, zuta6_max, index_value, source,
  is_official) on public.thresholds to authenticated;
create policy thresholds_from_proposal on public.thresholds
  for insert to authenticated
  with check (
    (select private.is_admin())
    and not is_official
    and valid_until = (valid_from + interval '1 month' - interval '1 day')::date
    and exists (
      select 1 from public.threshold_proposals p
      where p.status = 'pending' and p.valid_from = thresholds.valid_from
        and p.no_tender_max = thresholds.no_tender_max and p.zuta4_max = thresholds.zuta4_max
        and p.zuta6_max = thresholds.zuta6_max and p.index_value is not distinct from
          thresholds.index_value and p.source = thresholds.source
    )
  );

create function private.check_proposal_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Only an admin decides threshold proposals' using errcode = '42501';
  end if;
  if old.status <> 'pending' then
    raise exception 'reason:already_decided' using errcode = 'P0002';
  end if;
  if new.status = 'rejected' or coalesce(new.decision_note, '') <> '' then
    perform private.raise_rule(private.rule_problem('decision_note', new.decision_note));
  end if;
  if new.status = 'approved' and not exists (
    select 1 from public.thresholds t
    where t.id = new.threshold_id and t.valid_from = old.valid_from
  ) then
    raise exception 'An approved proposal needs its threshold' using errcode = '42501';
  end if;
  if new.status = 'rejected' and new.threshold_id is not null then
    raise exception 'A rejected proposal has no threshold' using errcode = '42501';
  end if;
  new.decision_note := nullif(trim(new.decision_note), '');
  new.decided_at := now();
  new.decided_by := auth.uid();
  return new;
end;
$$;
revoke all on function private.check_proposal_decision() from public, anon;
grant execute on function private.check_proposal_decision() to authenticated;
create trigger check_decision
  before update of status, decided_at, decided_by, threshold_id, decision_note
  on public.threshold_proposals
  for each row execute function private.check_proposal_decision();

grant update (status, decided_at, decided_by, threshold_id, decision_note)
  on public.threshold_proposals to authenticated;
create policy threshold_proposals_decide on public.threshold_proposals
  for update to authenticated
  using ((select private.is_admin()) and status = 'pending')
  with check (status in ('approved', 'rejected'));
