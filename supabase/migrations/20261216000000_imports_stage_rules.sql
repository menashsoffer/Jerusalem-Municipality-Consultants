-- stage_excel_import moves to the api function (#398). The rules the function checked inside
-- security definer move here, where a direct write to source_documents, import_batches or
-- import_rows meets them too: a valid file name, path and hash, a file in the bucket, a
-- consistent registry and version, a row count in range, and safe, well-formed staged rows.
-- The old function stays: it runs as its owner, so these triggers (which only act for the
-- authenticated role) do not touch it.

-- Pure checks on a value; they read no table, so callers may run them.
grant execute on function private.excel_unsafe(text) to authenticated;
grant execute on function private.excel_edited_ok(jsonb) to authenticated;

-- Invoker on purpose: current_user is the caller, and the storage policy lets only an admin
-- see the file. A security definer caller (the old functions) passes untouched.
create function private.check_excel_document()
returns trigger language plpgsql set search_path = '' as $$
declare
  extension text := substring(lower(coalesce(new.file_name, '')) from '(xlsx|csv)$');
begin
  if current_user <> 'authenticated' or new.storage_path is null then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if new.content_sha256 is null or new.content_sha256 !~ '^[0-9a-f]{64}$'
    or length(new.storage_path) not between 1 and 500
    or length(coalesce(new.file_name, '')) not between 1 and 300
    or extension is null or private.excel_unsafe(new.file_name)
    or new.storage_path <> 'excel/' || new.content_sha256 || '.' || extension
  then
    raise exception 'reason:import_batch_invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'source-files'
      and o.name = new.storage_path
      and (o.metadata ->> 'size')::bigint between 1 and 5242880) then
    raise exception 'reason:import_file_missing' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_excel_document() from public, anon;
grant execute on function private.check_excel_document() to authenticated;
create trigger check_excel_document before insert on public.source_documents
  for each row execute function private.check_excel_document();

create function private.check_excel_batch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' or new.script_name <> 'excel_import' then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if new.row_count not between 1 and 5000 or new.source_document_id is null
    or not exists (select 1 from public.source_documents d
      where d.id = new.source_document_id and d.storage_path is not null) then
    raise exception 'reason:import_batch_invalid' using errcode = '22023';
  end if;
  if (new.registry_id is null) <> (new.registry_version_id is null)
    or (new.registry_version_id is not null and not exists (
      select 1 from public.registry_versions v
      where v.id = new.registry_version_id and v.registry_id = new.registry_id)) then
    raise exception 'reason:import_registry_invalid' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_excel_batch() from public, anon;
grant execute on function private.check_excel_batch() to authenticated;
create trigger check_excel_batch before insert on public.import_batches
  for each row execute function private.check_excel_batch();

-- A staged row is a pending hold: no decision, target or error until the review.
create function private.check_excel_row_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' or not exists (
    select 1 from public.import_batches b
    where b.id = new.batch_id and b.script_name = 'excel_import') then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if jsonb_typeof(new.raw) <> 'object' or new.row_number > 99999999
    or (new.edited is not null and not private.excel_edited_ok(new.edited))
    or (case when jsonb_typeof(new.raw) = 'object'
      then (select count(*) from jsonb_object_keys(new.raw)) else 0 end) > 200
    or new.status <> 'pending' or new.decision is distinct from 'hold'
    or new.target_supplier_id is not null or new.error is not null
    or new.decided_by is not null or new.decided_at is not null then
    raise exception 'reason:import_row_invalid' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_excel_row_insert() from public, anon;
grant execute on function private.check_excel_row_insert() to authenticated;
create trigger check_excel_row_insert before insert on public.import_rows
  for each row execute function private.check_excel_row_insert();

-- The suggestions for the pending rows of a batch (stage and reopen). Matching reads
-- suppliers and names across the registry, so it stays behind a definer that checks the caller.
create function public.import_batch_candidates(batch uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('row_id', r.id,
      'candidates', private.excel_candidates(r.edited)) order by r.row_number), '[]'::jsonb)
    from public.import_rows r where r.batch_id = batch and r.status = 'pending');
end;
$$;
revoke all on function public.import_batch_candidates(uuid) from public, anon, authenticated;
grant execute on function public.import_batch_candidates(uuid) to authenticated;
