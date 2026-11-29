-- Approaches, answers and the award move from security definer functions to the api
-- function, which runs as the signed-in user (decision 0007, plan in issue #308). The code
-- holds the business rules; this migration keeps in the database what protects a sealed
-- offer (supplier-approaches-spec-he.md 7): staff never read its amount, VAT, note or file
-- before the deadline, whichever way they reach the data. The old functions keep working
-- until the site has moved.

-- 1. Staff read answers only through this view. It runs as its owner, so the table stays
-- closed, and it filters by the request's unit itself. One row per current answer.
create view public.approach_answers with (security_barrier) as
select x.id, x.approach_id, x.answer,
  case when sealed then null else x.offer_amount end as offer_amount,
  case when sealed then null else x.offer_includes_vat end as offer_includes_vat,
  x.decline_reason,
  case when sealed then null else x.note end as note,
  case when sealed then null else x.file_path end as file_path,
  x.source, x.received_on, x.created_at, s.approach_sealed as sealed
from public.approach_responses x
join public.supplier_approaches a on a.id = x.approach_id
cross join lateral (select private.approach_sealed(a) as approach_sealed,
  private.approach_sealed(a) and x.answer = 'offer' as sealed) s
where x.withdrawn_at is null
  and (private.in_unit(private.request_unit(a.request_id), array['editor', 'unit_manager'])
    or private.can_read_all());
revoke all on public.approach_answers from public, anon, authenticated;
-- A view checks the caller's right to run the functions it calls. This one only compares the
-- deadline with today, which the caller can read on supplier_approaches anyway.
grant execute on function private.approach_sealed(public.supplier_approaches),
  private.israel_today() to authenticated;
grant select on public.approach_answers to authenticated;

-- 2. A deadline only moves later, and once set it stays. Moving it earlier would open
-- sealed offers before their time. Like the content rules, only signed-in writes are checked.
create function private.check_deadline_move()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not private.signed_in_write() then return new; end if;
  if old.respond_by is not null
    and (new.respond_by is null or new.respond_by < old.respond_by) then
    raise exception 'reason:approach_deadline' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_deadline_move() from public, anon;
create trigger check_deadline_move before update of respond_by on public.supplier_approaches
  for each row execute function private.check_deadline_move();

grant insert (respond_by), update (respond_by, deadline_note)
  on public.supplier_approaches to authenticated;

-- The request an approach belongs to, for the policies below.
create function private.approach_request(approach uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select a.request_id from public.supplier_approaches a where a.id = approach
$$;
revoke all on function private.approach_request(uuid) from public, anon;
grant execute on function private.approach_request(uuid) to authenticated;

-- 3. Staff record an answer that came by email or phone: a staff answer only, with no file
-- and no supplier account, for a request of their unit. The unique index keeps one current
-- answer per approach.
grant insert (id, approach_id, answer, offer_amount, offer_includes_vat, decline_reason, note,
  source, received_on) on public.approach_responses to authenticated;
create policy approach_responses_staff_insert on public.approach_responses for insert
  to authenticated with check (
    source = 'staff' and account_id is null and file_path is null and withdrawn_at is null
    and received_on is not null
    and private.in_unit(private.request_unit(private.approach_request(approach_id)),
      array['editor', 'unit_manager'])
  );

-- 4. The award. The person and the time come from the database, and the winning approach
-- must belong to the request, be past its deadline and hold a current offer.
create function private.check_award()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target public.supplier_approaches;
begin
  if not private.signed_in_write()
    or new.awarded_approach_id is not distinct from old.awarded_approach_id then
    return new;
  end if;
  select * into target from public.supplier_approaches a where a.id = new.awarded_approach_id;
  if old.awarded_approach_id is not null or new.status <> 'awarded' or target.id is null
    or target.request_id <> new.id or private.approach_sealed(target)
    or new.supplier_id is distinct from target.supplier_id or not exists (
      select 1 from public.approach_responses x
      where x.approach_id = target.id and x.withdrawn_at is null and x.answer = 'offer') then
    raise exception 'reason:approach_award_offer' using errcode = '22023';
  end if;
  new.awarded_at := now();
  new.awarded_by := auth.uid();
  return new;
end;
$$;
revoke all on function private.check_award() from public, anon;
create trigger check_award before update of awarded_approach_id on public.engagement_requests
  for each row execute function private.check_award();

grant update (awarded_approach_id, award_note) on public.engagement_requests to authenticated;
alter policy engagement_requests_update on public.engagement_requests
  with check (
    private.in_unit(unit_id, array['unit_manager'])
    or (private.in_unit(unit_id, array['editor'])
      and status in ('draft', 'submitted', 'cancelled', 'awarded'))
  );
