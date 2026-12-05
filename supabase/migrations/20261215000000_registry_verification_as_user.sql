-- registry_reviews, registry_review and set_registry_validity move to the api function (#342).
-- Same bodies, role checks and error codes as the public functions, which stay untouched for the
-- week of overlap after the site switch.
-- - The two reads stay security definer with the role check inside: memberships and suppliers
--   have no member read policies.
-- - The write now runs as the caller, so its rules live where a direct update meets them too:
--   a policy lets the reviewer of the registry update its versions, and a trigger limits a
--   non-admin to valid_until, refuses a date before valid_from (22023) and stamps updated_at.

create function private.registry_reviews()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := private.israel_today();
begin
  if not (private.is_admin() or private.has_role(array['unit_manager'])) then
    raise exception 'Only an admin or a unit manager reviews registries' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('registry_id', r.id, 'name', r.name,
      'unit', u.name, 'version_id', v.id, 'document', d.url, 'valid_from', v.valid_from,
      'valid_until', v.valid_until, 'counts', private.version_counts(v.id, today))
      order by r.name)
    from public.registries r
    join public.registry_versions v on v.id = private.current_version(r.id)
    left join public.org_units u on u.id = r.owner_unit_id
    left join public.source_documents d on d.id = v.source_document_id
    where r.status = 'active' and private.reviews_registry(r.id)), '[]'::jsonb);
end
$$;
revoke all on function private.registry_reviews() from public, anon;
grant execute on function private.registry_reviews() to authenticated;

create function private.registry_review(version uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  registry uuid;
begin
  select v.registry_id into registry from public.registry_versions v where v.id = version;
  if registry is null or not private.reviews_registry(registry) then
    raise exception 'Not permitted to review this registry' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('registry_id', r.id, 'name', r.name, 'version_id', v.id,
      'document', d.url, 'valid_from', v.valid_from, 'valid_until', v.valid_until,
      'members', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'supplier_id', s.id,
          'supplier', s.display_name, 'name_as_published', m.name_as_published,
          'field', f.source_text, 'source_page', m.source_page,
          'registered_until', m.registered_until, 'review_status', m.review_status,
          'note', m.note)
          order by m.source_page nulls last, coalesce(m.name_as_published, s.display_name))
        from public.memberships m
        join public.suppliers s on s.id = m.supplier_id
        left join public.registry_fields f on f.id = m.registry_field_id
        where m.registry_version_id = v.id and m.review_status <> 'removed'), '[]'::jsonb))
    from public.registry_versions v
    join public.registries r on r.id = v.registry_id
    left join public.source_documents d on d.id = v.source_document_id
    where v.id = version);
end
$$;
revoke all on function private.registry_review(uuid) from public, anon;
grant execute on function private.registry_review(uuid) to authenticated;

-- The reviewer of the registry (an admin, or the manager of its unit) may update its versions.
-- This ORs with the admin policy; the trigger below limits what a non-admin may change.
create policy registry_versions_review on public.registry_versions
  for update to authenticated
  using (private.reviews_registry(registry_id))
  with check (private.reviews_registry(registry_id));

-- Invoker on purpose: current_user is `authenticated` only for a write the caller sends
-- itself; imports and the old security definer functions run as their owner and pass.
create function private.check_registry_validity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if not private.is_admin()
    and (to_jsonb(new) - 'valid_until' - 'updated_at')
      is distinct from (to_jsonb(old) - 'valid_until' - 'updated_at') then
    raise exception 'Only an admin changes more than the validity' using errcode = '42501';
  end if;
  if new.valid_until is not null and new.valid_from is not null
    and new.valid_until < new.valid_from then
    raise exception 'Valid until is before the registry started' using errcode = '22023';
  end if;
  if new.valid_until is distinct from old.valid_until then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.check_registry_validity() from public, anon;
create trigger check_validity before update on public.registry_versions
  for each row execute function private.check_registry_validity();
