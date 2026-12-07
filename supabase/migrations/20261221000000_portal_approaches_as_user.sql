-- #453: portal_approaches (the supplier's list of approaches) moves to the api function
-- (route portal/approaches), which runs as the caller (server-layer guide, section 3.6).
-- approach_responses stays closed to every direct read (a sealed offer must not be seen by
-- anyone in the municipality before its deadline), so the read stays in a helper. The helper
-- checks the caller is linked to the supplier, so staff and other suppliers are refused.
-- The old public.portal_approaches stays until the site has switched.

create function private.portal_approaches_read(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.portal_role(target) is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'subject', r.subject,
      'unit_name', u.name, 'approached_on', a.approached_on, 'respond_by', a.respond_by,
      'needed_by', r.needed_by, 'cancelled', r.status in ('cancelled', 'rejected'),
      'open', private.approach_sealed(a) and not private.request_closed(r.id),
      'result', private.approach_result(a, r),
      'answer', (select private.response_json(x) from public.approach_responses x
        where x.approach_id = a.id order by x.created_at desc limit 1))
      order by a.respond_by desc, a.created_at desc)
    from public.supplier_approaches a
    join public.engagement_requests r on r.id = a.request_id
    join public.org_units u on u.id = r.unit_id
    where a.supplier_id = target and a.respond_by is not null),
    '[]'::jsonb);
end;
$$;
revoke all on function private.portal_approaches_read(uuid) from public, anon;
grant execute on function private.portal_approaches_read(uuid) to authenticated;
