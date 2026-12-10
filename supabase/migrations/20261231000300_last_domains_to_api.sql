-- #489: the last SQL functions the site calls move to the api function (server-layer guide,
-- section 3.6). Routes: access/profiles/approve and access/changes/request (#489 part 1),
-- registries/memberships/decide, identifiers/kinds/suggest and identifiers/kinds/decide,
-- usage/summary, usage/events and usage/telemetry.
--
-- approve_profile and decide_membership need nothing here: the route writes as the caller and
-- the policies and triggers of 20261206000000 and 20261125120000 apply the rules.
--
-- The others write rows the caller has no policy for (change requests, kind suggestions,
-- usage counts, telemetry) or count over the whole table, so they stay security definer and
-- move to the private schema with the same bodies. PostgREST does not expose private, so only
-- the api reaches them. Each checks its caller itself, as the public function did, so a direct
-- call gives nothing the route would not. The only change: the PostgREST-only codes PT401,
-- PT403, PT404 and PT429 become 42501, 42501, P0002 and 54000, which the api answers with the
-- same 403, 404 and 429. The public functions stay until the site has switched (#489 part 3).

-- request_access_change
create function private.request_access_change(
  change_kind text,
  why text,
  wanted_role text default null,
  target_unit uuid default null,
  target_grant uuid default null,
  new_details jsonb default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  request public.access_change_requests;
begin
  if not exists (select 1 from public.profiles where user_id = me and status = 'active') then
    raise exception 'Only an active user may ask for a change' using errcode = '42501';
  end if;
  perform private.raise_rule(private.rule_problem('access_reason', why));
  if change_kind = 'details' then
    perform private.raise_rule(private.details_problem(new_details));
  elsif change_kind = 'remove_role' and not exists (
    select 1 from public.role_grants
    where id = target_grant and user_id = me and revoked_at is null
  ) then
    raise exception 'invalid:bad_choice' using errcode = '22023';
  elsif change_kind in ('add_role', 'move_unit') and target_unit is not null and not exists (
    select 1 from public.org_units where id = target_unit and active
  ) then
    raise exception 'invalid:bad_choice' using errcode = '22023';
  end if;
  insert into public.access_change_requests
    (user_id, kind, role, unit_id, grant_id, details, reason)
  values (
    me, change_kind,
    case when change_kind = 'add_role' then wanted_role end,
    case when change_kind in ('add_role', 'move_unit') then target_unit end,
    case when change_kind = 'remove_role' then target_grant end,
    case when change_kind = 'details' then new_details end,
    trim(why)
  )
  returning * into request;
  if private.is_admin() then
    perform private.apply_access_change(request);
    update public.access_change_requests
    set status = 'approved', decided_at = now(), decided_by = me, updated_at = now()
    where id = request.id;
  end if;
  return request.id;
end;
$$;

-- submit_supplier_change
create function private.submit_supplier_change(change jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.suppliers := private.change_supplier(change, true);
  checks jsonb := private.supplier_change_checks(s, change);
  outcome text := private.change_outcome(checks);
  reason text := nullif(trim(change ->> 'reason'), '');
  admin boolean := private.is_admin();
  r public.supplier_change_requests;
begin
  if outcome = 'red' then
    raise exception 'reason:change_blocked' using errcode = '22023';
  end if;
  if (reason is not null or change ->> 'kind' = 'rename'
    or (outcome = 'yellow' and (admin or change ->> 'kind' <> 'contact')))
    and private.text_problem(reason, 3, 500, 2) is not null then
    raise exception 'reason:change_reason_required' using errcode = '22023';
  end if;
  insert into public.supplier_change_requests (supplier_id, change_kind, contact_kind,
    contact_id, old_value, new_value, reason, checks, outcome, status, decided_by, decided_at)
  values (s.id, change ->> 'kind', nullif(change ->> 'contact_kind', ''),
    nullif(change ->> 'contact_id', '')::uuid,
    private.change_old_value(s, change ->> 'kind', nullif(change ->> 'contact_id', '')::uuid),
    nullif(trim(change ->> 'value'), ''), reason, checks, outcome,
    case when admin then 'approved' when outcome = 'green' then 'applied' else 'pending' end,
    case when admin then auth.uid() end, case when admin then now() end)
  returning * into r;
  if r.status <> 'pending' then perform private.apply_supplier_change(r); end if;
  return jsonb_build_object('request_id', r.id, 'status', r.status, 'outcome', outcome,
    'checks', checks);
end;
$$;

-- suggest_supplier_kinds
create function private.suggest_supplier_kinds()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  created integer;
  unknown integer;
begin
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  with candidates as (
    select s.id, private.suggested_kind(s) as suggestion
    from public.suppliers s
    where s.status = 'active' and s.entity_kind = 'unknown'
      and not exists (select 1 from public.kind_suggestions k
        where k.supplier_id = s.id and k.status = 'pending')
  ), inserted as (
    insert into public.kind_suggestions (supplier_id, suggested_kind, strength, reasons,
      created_by)
    select c.id, c.suggestion ->> 'kind', c.suggestion ->> 'strength', c.suggestion -> 'reasons',
      auth.uid()
    from candidates c
    where c.suggestion is not null and not exists (select 1 from public.kind_suggestions k
      where k.supplier_id = c.id and k.status = 'rejected'
        and k.suggested_kind = c.suggestion ->> 'kind')
    returning 1
  )
  select count(*) into created from inserted;
  select count(*) into unknown from public.suppliers
  where status = 'active' and entity_kind = 'unknown';
  return jsonb_build_object('created', created, 'unknown', unknown);
end;
$$;

-- decide_kind_suggestion
create function private.decide_kind_suggestion(target uuid, accept boolean)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.kind_suggestions;
  answer jsonb;
begin
  if not private.has_role(array['editor', 'unit_manager']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into k from public.kind_suggestions where id = target for update;
  if not found or k.status <> 'pending' then
    raise exception 'Suggestion not found' using errcode = 'P0002';
  end if;
  if not accept then
    update public.kind_suggestions set status = 'rejected', decided_by = auth.uid(),
      decided_at = now() where id = k.id;
    return 'rejected';
  end if;
  if (select entity_kind from public.suppliers where id = k.supplier_id) <> 'unknown' then
    update public.kind_suggestions set status = 'outdated', decided_by = auth.uid(),
      decided_at = now() where id = k.id;
    return 'outdated';
  end if;
  answer := private.submit_supplier_change(jsonb_build_object('supplier_id', k.supplier_id,
    'kind', 'entity_kind', 'value', k.suggested_kind, 'reason', private.suggestion_reason(k)));
  update public.kind_suggestions set status = 'accepted',
    request_id = (answer ->> 'request_id')::uuid, decided_by = auth.uid(), decided_at = now()
  where id = k.id;
  return answer ->> 'status';
end;
$$;

-- usage_summary
create function private.usage_summary(from_day date, to_day date, only_role text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if from_day is null or to_day is null or from_day > to_day or to_day - from_day > 400 then
    raise exception 'Invalid range' using errcode = '22023';
  end if;
  return (
    with r as (select * from private.usage_rows(from_day, to_day, only_role))
    select jsonb_build_object(
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'role', role,
          'visitors', visitors, 'visits', visits) order by day, role)
        from r where kind = 'visit_start'), '[]'::jsonb),
      'screens', coalesce((select jsonb_agg(jsonb_build_object('screen', screen,
          'views', views, 'exits', exits, 'total_ms', total_ms) order by views desc, screen)
        from (select screen, sum(events) filter (where kind = 'screen_view') views,
            sum(events) filter (where kind = 'visit_end') exits,
            sum(duration_ms) filter (where kind = 'screen_view') total_ms
          from r where kind in ('screen_view', 'visit_end') group by screen) s), '[]'::jsonb),
      'actions', coalesce((select jsonb_agg(jsonb_build_object('screen', screen,
          'action', action, 'count', n) order by n desc, screen, action)
        from (select screen, action, sum(events) n from r where kind = 'action'
          group by screen, action) a), '[]'::jsonb),
      'steps', coalesce((select jsonb_agg(jsonb_build_object('screen', screen, 'step', step,
          'visits', n) order by screen, step)
        from (select screen, step, sum(visits) n from r where kind = 'step'
          group by screen, step) t), '[]'::jsonb),
      'visit_ms', coalesce((select sum(duration_ms) from r where kind = 'visit_end'), 0),
      'ended_visits', coalesce((select sum(events) from r where kind = 'visit_end'), 0)
    )
  );
end $$;

-- record_usage_events
create function private.record_usage_events(events jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare caller_role text; key text;
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  perform private.check_usage_batch(events);
  if not private.take_quota('usage_events', 120, interval '1 hour') then
    raise exception 'Too many reports' using errcode = '54000';
  end if;
  caller_role := private.usage_role();
  key := private.usage_visitor_key();
  insert into public.usage_events
    (visit_id, visitor_key, role, kind, screen, action, step, duration_ms, device)
  select e.visit_id, key, caller_role, e.kind, e.screen, e.action, e.step, e.duration_ms,
    e.device
  from jsonb_to_recordset(events) as e(visit_id uuid, kind text, screen text, action text,
    step integer, duration_ms integer, device text);
  perform private.roll_up_usage();
end $$;

-- record_web_telemetry
create function private.record_web_telemetry(events jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare item jsonb; caller_role text;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not private.is_member() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if jsonb_typeof(events) is distinct from 'array' then
    raise exception 'Expected an array' using errcode = '22023';
  end if;
  if jsonb_array_length(events) not between 1 and 50 then
    raise exception 'Invalid batch size' using errcode = '22023';
  end if;
  for item in select jsonb_array_elements(events) loop
    if jsonb_typeof(item) is distinct from 'object'
      or item - array['name','value','bounded','error_code','boundary','kind','screen','cause',
        'request','device','site_version'] <> '{}'::jsonb
      or jsonb_typeof(item->'name') is distinct from 'string'
      or (item ? 'value' and jsonb_typeof(item->'value') not in ('number','null'))
      or (item ? 'bounded' and jsonb_typeof(item->'bounded') <> 'boolean')
      or exists (
        select 1 from unnest(array['error_code','boundary','kind','screen','cause','request',
          'device','site_version']) as k
        where item ? k and jsonb_typeof(item->k) not in ('string','null')) then
      raise exception 'Invalid telemetry fields' using errcode = '22023';
    end if;
  end loop;
  if not private.take_quota('web_telemetry',120,interval '1 hour') then
    raise exception 'Too many reports' using errcode = '54000';
  end if;
  caller_role := private.usage_role();
  insert into public.web_telemetry(name,value,bounded,error_code,boundary,kind,screen,cause,
      request,role,device,site_version)
    select name,value,coalesce(bounded,false),error_code,boundary,kind,screen,cause,request,
      case when name = 'error' then caller_role end,device,site_version
    from jsonb_to_recordset(events) as e(name text,value numeric,bounded boolean,
      error_code text,boundary text,kind text,screen text,cause text,request text,device text,
      site_version text);
end $$;

-- submit_supplier_change is only reached from decide_kind_suggestion, which runs as its owner.
revoke all on function private.submit_supplier_change(jsonb) from public, anon, authenticated;
revoke all on function private.request_access_change(text, text, text, uuid, uuid, jsonb),
  private.suggest_supplier_kinds(), private.decide_kind_suggestion(uuid, boolean),
  private.usage_summary(date, date, text), private.record_usage_events(jsonb),
  private.record_web_telemetry(jsonb) from public, anon;
grant execute on function private.request_access_change(text, text, text, uuid, uuid, jsonb),
  private.suggest_supplier_kinds(), private.decide_kind_suggestion(uuid, boolean),
  private.usage_summary(date, date, text), private.record_usage_events(jsonb),
  private.record_web_telemetry(jsonb) to authenticated;
