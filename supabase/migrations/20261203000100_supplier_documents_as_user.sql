-- decide_supplier_document moves to the api function (#339). The caller now updates the
-- document as itself, so what the function guarded moves to the table: only an admin decides,
-- only a waiting document, a reject needs a reason, a corrected date must be a real day within
-- ten years, an approval replaces the earlier approved document of the kind, and the review is
-- stamped here. The old function stays until the site has used the new route for a week.

-- The date check is a pure rule; the api asks for it when a corrected date arrives as text.
grant execute on function private.document_until(text) to authenticated;

create function private.decide_document(stored public.supplier_documents,
  wanted public.supplier_documents)
returns public.supplier_documents language plpgsql volatile security definer
set search_path = '' as $$
declare
  note text := nullif(trim(wanted.review_note), '');
begin
  -- Granted to authenticated for the invoker trigger, so a direct call must meet the same rule.
  if not (select private.is_admin()) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if wanted.status = 'rejected' then
    if length(coalesce(note, '')) < 2 then
      raise exception 'reason:reason_required' using errcode = '22023';
    end if;
  else
    if wanted.valid_until is distinct from stored.valid_until then
      stored.valid_until := private.document_until(wanted.valid_until::text);
    end if;
    update public.supplier_documents d set status = 'replaced'
    where d.supplier_id = stored.supplier_id and d.kind = stored.kind
      and d.status = 'approved' and d.id <> stored.id;
  end if;
  stored.status := wanted.status;
  stored.reviewed_by := auth.uid();
  stored.reviewed_at := now();
  stored.review_note := note;
  return stored;
end;
$$;

-- Invoker on purpose, as stage_account_write: the old definer functions pass untouched.
create function private.stage_document_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
    return private.decide_document(old, new);
  end if;
  raise exception 'A document moves only from waiting to decided' using errcode = '42501';
end;
$$;

create trigger stage_document before update of status, valid_until, review_note
  on public.supplier_documents for each row execute function private.stage_document_write();

revoke all on function private.decide_document(public.supplier_documents,
  public.supplier_documents), private.stage_document_write() from public, anon;
grant execute on function private.decide_document(public.supplier_documents,
  public.supplier_documents), private.stage_document_write() to authenticated;

grant update (status, valid_until, review_note) on public.supplier_documents to authenticated;
create policy supplier_documents_decide on public.supplier_documents for update to authenticated
  using ((select private.is_admin()) and status = 'pending')
  with check (status in ('approved', 'rejected'));
