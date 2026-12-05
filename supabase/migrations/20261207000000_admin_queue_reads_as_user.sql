-- addresses_to_check, load_control and error_cases move to the api function (#380). Same
-- bodies, role checks, error codes and security modes as the public functions, which stay
-- untouched for the assistant tools and the week of overlap after the site switch.
-- The tables behind them have no policies for authenticated, so the role check stays inside.

create function private.addresses_to_check()
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Not authorized to list addresses' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'counts', (select jsonb_build_object(
      'found', count(*) filter (where a.result = 'found' and a.checked_value = c.value),
      'approximate', count(*) filter (where a.result = 'approximate' and a.checked_value = c.value),
      'not_found', count(*) filter (where a.result = 'not_found' and a.checked_value = c.value),
      'waiting', count(*) filter (where a.contact_id is null or a.checked_value <> c.value
        or a.result = 'failed'))
      from public.supplier_contacts c
      left join public.address_checks a on a.contact_id = c.id
      where c.kind = 'address' and c.status = 'current'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('contact_id', c.id,
        'supplier_id', s.id, 'supplier_name', s.display_name, 'value', c.value,
        'result', a.result, 'map_label', a.map_label, 'checked_at', a.checked_at)
        order by a.result desc, s.display_name)
      from public.address_checks a
      join public.supplier_contacts c on c.id = a.contact_id and a.checked_value = c.value
      join public.suppliers s on s.id = c.supplier_id
      where c.status = 'current' and a.result in ('approximate', 'not_found')), '[]'::jsonb)
  );
end
$$;

create function private.load_control()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or private.has_role(array['auditor'])) then
    raise exception 'Only an admin or an auditor reads load control' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.started_at desc) from (
      select job, status, started_at, finished_at from public.job_runs
      order by started_at desc limit 20) j), '[]'::jsonb),
    'batches', coalesce((select jsonb_agg(to_jsonb(b) order by b.created_at desc) from (
      select b.script_name, b.status, b.row_count, b.created_at,
        count(r.id) filter (where r.status = 'pending')::int as pending,
        count(r.id) filter (where r.status = 'duplicate')::int as duplicates
      from public.import_batches b left join public.import_rows r on r.batch_id = b.id
      group by b.id order by b.created_at desc limit 20) b), '[]'::jsonb),
    'registries', coalesce((select jsonb_agg(to_jsonb(g) order by g.name) from (
      select r.name, r.status,
        count(m.id) filter (where m.review_status not in ('rejected', 'removed'))::int
          as memberships,
        count(m.id) filter (where m.review_status = 'needs_review')::int as needs_review,
        count(m.id) filter (where m.review_status = 'verified')::int as verified
      from public.registries r
      left join public.registry_versions v on v.registry_id = r.id
      left join public.memberships m on m.registry_version_id = v.id
      group by r.id) g), '[]'::jsonb),
    'candidates', coalesce((select jsonb_object_agg(source, n) from (
      select source, count(*)::int as n from public.identifier_candidates
      where status = 'pending' group by source) c), '{}'::jsonb),
    'identifiers_pending', (select count(*)::int from public.supplier_identifiers
      where review_status = 'needs_review'),
    -- A shared name is only a reason to look, never proof of the same supplier.
    'same_names', (select count(*)::int from (
      select 1 from public.suppliers where status <> 'merged'
      group by lower(trim(display_name)) having count(*) > 1) d),
    'venues', (select count(*)::int from public.venue_specs)
  );
end;
$$;

-- days null returns all of them; the old default of 7 is applied by the caller.
create function private.error_cases(days integer)
returns table (id bigint, created_at timestamptz, kind text, screen text, cause text,
  request text, error_code text, boundary text, role text, device text, site_version text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if days is not null and days not between 1 and 3650 then
    raise exception 'Invalid range' using errcode = '22023';
  end if;
  return query
    select t.id, t.created_at, coalesce(t.kind, 'system'), coalesce(t.screen, 'other'),
      coalesce(t.cause, 'unknown'), t.request, t.error_code, t.boundary, t.role, t.device,
      t.site_version
    from public.web_telemetry t
    where t.name = 'error'
      and (days is null or t.created_at >= now() - make_interval(days => days))
    order by t.created_at desc, t.id desc
    limit 2000;
end $$;

revoke all on function private.addresses_to_check(), private.load_control(),
  private.error_cases(integer) from public, anon;
grant execute on function private.addresses_to_check(), private.load_control(),
  private.error_cases(integer) to authenticated;
