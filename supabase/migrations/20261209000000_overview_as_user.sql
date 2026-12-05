-- #344: the home screen's counts and the search log move to the api function (routes
-- overview/home, overview/admin, overview/search). The routes read as the caller; these
-- helpers cover what RLS hides from a member. Each is security definer, granted to
-- authenticated, and checks the caller's role itself, so calling it directly gives nothing
-- the route would not. The old home_overview, admin_overview and record_search stay until the
-- site and the bot have switched.

-- Suppliers with a verified number of any kind, personal ID numbers included (hidden from a
-- viewer row by row, but the count is shown to every member).
create function private.identified_suppliers()
returns integer language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or private.is_member()) then
    raise exception 'Only active members see the overview' using errcode = '42501';
  end if;
  return (select count(distinct i.supplier_id)::integer
    from public.supplier_identifiers i
    join public.suppliers s on s.id = i.supplier_id and s.status = 'active'
    where i.review_status = 'verified');
end
$$;

-- Registrations under review count too, though a viewer reads only verified ones.
create function private.membership_counts()
returns table (memberships integer, memberships_verified integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or private.is_member()) then
    raise exception 'Only active members see the overview' using errcode = '42501';
  end if;
  return query select
    (count(*) filter (where m.review_status <> 'rejected'))::integer,
    (count(*) filter (where m.review_status = 'verified'))::integer
    from public.memberships m;
end
$$;

-- The five registries with the most lapsed registrations (private.lapsed_registrations), over
-- every registration, as rows.
create function private.lapsed_pools(today date)
returns table (registry_id uuid, name text, count integer, ended_on text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or private.is_member()) then
    raise exception 'Only active members see the overview' using errcode = '42501';
  end if;
  return query select (x->>'registry_id')::uuid, x->>'name', (x->>'count')::integer,
    x->>'ended_on'
    from jsonb_array_elements(private.lapsed_registrations(today)) x;
end
$$;

-- Requests in the caller's units (all for an admin) whose offers are all open.
create function private.awaiting_award()
returns integer language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or private.is_member()) then
    raise exception 'Only active members see the overview' using errcode = '42501';
  end if;
  return private.requests_to_award(private.is_admin());
end
$$;

-- The three words searched most in the last 30 days, each at least 3 times.
create function private.popular_search_terms()
returns table (term text, count integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or private.is_member()) then
    raise exception 'Only active members see the overview' using errcode = '42501';
  end if;
  return query
    select s.term, sum(s.hits)::integer
    from private.search_terms s
    where s.day > private.israel_today() - 30
    group by s.term
    having sum(s.hits) >= 3
    order by 2 desc, 1
    limit 3;
end
$$;

-- Counts one search word for today. The word must already be in the kept form
-- (private.search_term), so nothing else, such as a number, reaches the log.
create function private.count_search(word text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  today date := private.israel_today();
begin
  if not (private.is_admin() or private.is_member()) then
    raise exception 'Only active members record searches' using errcode = '42501';
  end if;
  if word is null or private.search_term(word) is distinct from word then
    raise exception 'invalid:search_term' using errcode = '22023';
  end if;
  insert into private.search_terms as s (term, day) values (word, today)
    on conflict (term, day) do update set hits = s.hits + 1;
  delete from private.search_terms where day < today - 90;
end
$$;

revoke all on function private.identified_suppliers(), private.membership_counts(),
  private.lapsed_pools(date), private.awaiting_award(), private.popular_search_terms(),
  private.count_search(text) from public, anon;
grant execute on function private.identified_suppliers(), private.membership_counts(),
  private.lapsed_pools(date), private.awaiting_award(), private.popular_search_terms(),
  private.count_search(text) to authenticated;
