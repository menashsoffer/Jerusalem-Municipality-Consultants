-- #408: portal_documents and portal_save_document move to the api function (routes
-- portal/documents and portal/documents/save), which runs as the caller.
-- - The read stays in a self-checking security definer helper (a supplier may not read the
--   table: the rows hold who reviewed them).
-- - The rules of portal_save_document move to the table: a before-insert trigger checks the
--   kind, date, file and quota, replaces the earlier waiting upload and stamps the account; a
--   column grant lets the caller send only the supplier, kind, path and date; a policy ties the
--   row to the caller's own suppliers.
-- The old portal_* functions stay until the site has switched.

create function private.portal_documents_read(supplier_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.portal_role(supplier_id) is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  return jsonb_build_object('kinds', to_jsonb(private.document_kinds(supplier_id)),
    'documents', coalesce((select jsonb_agg(private.document_json(d) order by d.created_at desc)
      from public.supplier_documents d
      where d.supplier_id = portal_documents_read.supplier_id and d.status <> 'replaced'),
      '[]'::jsonb));
end;
$$;

-- The document just saved, as portal_save_document answered. The caller cannot read the table,
-- so an insert returns nothing and the route reads the file back by its path here.
create function private.portal_document_saved(path text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  saved jsonb;
begin
  select private.document_json(d) into saved from public.supplier_documents d
  where d.storage_path = path and private.portal_role(d.supplier_id) is not null;
  if saved is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  return saved;
end;
$$;

-- As portal_save_document, on the row the caller sent. Only the insert trigger may call it.
create function private.stage_document(r public.supplier_documents)
returns public.supplier_documents language plpgsql volatile security definer
set search_path = '' as $$
declare
  path text := nullif(trim(r.storage_path), '');
begin
  if pg_trigger_depth() = 0 then
    raise exception 'Only a document may call this' using errcode = '42501';
  end if;
  perform private.require_portal_caller();
  if private.portal_role(r.supplier_id) is null then
    raise exception 'reason:supplier_unavailable' using errcode = 'P0002';
  end if;
  if not r.kind = any (private.document_kinds(r.supplier_id)) then
    raise exception 'reason:bad_choice' using errcode = '22023';
  end if;
  perform private.document_until(r.valid_until::text);
  if path is null or path not like r.supplier_id::text || '/%' or not exists (select 1
    from storage.objects o where o.bucket_id = 'supplier-documents' and o.name = path) then
    raise exception 'reason:file_required' using errcode = '22023';
  end if;
  if not private.take_quota('portal_document', 20, interval '1 day') then
    raise exception 'reason:too_many_attempts' using errcode = '54000';
  end if;
  update public.supplier_documents d set status = 'replaced'
  where d.supplier_id = r.supplier_id and d.kind = r.kind and d.status = 'pending';
  r.storage_path := path;
  r.account_id := (select a.id from public.supplier_accounts a where a.user_id = auth.uid()
    and a.supplier_id = r.supplier_id and a.status = 'active');
  return r;
end;
$$;

-- Invoker on purpose: current_user is `authenticated` only for an insert the caller sends
-- itself; portal_save_document and the staff functions run as their owner and pass untouched.
create function private.stage_document_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  return private.stage_document(new);
end;
$$;

create trigger stage_document_insert before insert on public.supplier_documents
  for each row execute function private.stage_document_insert();

grant insert (supplier_id, kind, storage_path, valid_until)
  on public.supplier_documents to authenticated;
create policy supplier_documents_upload on public.supplier_documents for insert
  to authenticated
  with check (supplier_id in (select private.my_supplier_ids()));

revoke all on function private.portal_documents_read(uuid), private.portal_document_saved(text),
  private.stage_document(public.supplier_documents), private.stage_document_insert()
  from public, anon;
grant execute on function private.portal_documents_read(uuid),
  private.portal_document_saved(text), private.stage_document(public.supplier_documents),
  private.stage_document_insert() to authenticated;
