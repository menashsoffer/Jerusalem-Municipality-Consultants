-- supplier_link_queue, supplier_area_accounts and supplier_document_queue move to the api
-- function (#339). Same rows and same role checks as the old functions; they stay definer
-- because the caller may not read auth.users (the email) itself.

create function private.link_queue()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'supplier_id', s.id,
      'supplier_name', s.display_name, 'status', a.status, 'method', a.method,
      'proof_path', a.proof_path, 'created_at', a.created_at,
      'email', u.email, 'first_name', p.first_name, 'last_name', p.last_name,
      'job_title', p.job_title, 'phone', p.phone) order by a.created_at)
    from public.supplier_accounts a
    join public.suppliers s on s.id = a.supplier_id
    left join auth.users u on u.id = a.user_id
    left join public.portal_people p on p.user_id = a.user_id
    where a.status = 'pending'
      or (a.status = 'active' and a.method = 'email_match'
        and a.created_at > now() - interval '7 days')), '[]'::jsonb);
end;
$$;

create function private.area_accounts(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_member() or private.can_read_all()) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'role', a.role,
      'status', a.status, 'method', a.method, 'created_at', a.created_at,
      'decided_at', a.decided_at, 'decision_note', a.decision_note, 'email', u.email,
      'first_name', p.first_name, 'last_name', p.last_name, 'job_title', p.job_title)
      order by a.created_at desc, a.id)
    from public.supplier_accounts a
    left join auth.users u on u.id = a.user_id
    left join public.portal_people p on p.user_id = a.user_id
    where a.supplier_id = target), '[]'::jsonb);
end;
$$;

create function private.document_queue()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(private.document_json(d) || jsonb_build_object(
      'supplier_id', s.id, 'supplier_name', s.display_name) order by d.created_at)
    from public.supplier_documents d join public.suppliers s on s.id = d.supplier_id
    where d.status = 'pending'), '[]'::jsonb);
end;
$$;

revoke all on function private.link_queue(), private.area_accounts(uuid),
  private.document_queue() from public, anon;
grant execute on function private.link_queue(), private.area_accounts(uuid),
  private.document_queue() to authenticated;
