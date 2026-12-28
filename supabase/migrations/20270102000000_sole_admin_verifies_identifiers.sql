-- A number the only admin accepts is verified by that decision (Menash, 28.12.2026, #527).
-- Until now nobody could verify it: the only admin added the row, and the rule asks for a second
-- person. The same exception already holds for memberships (20261125120000), and it ends the same
-- way: once a second active admin exists, the usual rule returns by itself. Suppliers keep it.
create or replace function private.guard_verification()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.review_status = 'verified'
    and (tg_op = 'INSERT' or old.review_status is distinct from 'verified') then
    if auth.uid() is not null and not private.has_role(array['unit_manager']) then
      raise exception 'Only a unit manager or an admin can verify' using errcode = '42501';
    end if;
    if auth.uid() is not null and auth.uid() = new.created_by
      and not (tg_table_name in ('memberships', 'supplier_identifiers')
        and private.sole_admin()) then
      raise exception 'reason:self_verification' using errcode = '42501';
    end if;
    new.verified_by := coalesce(auth.uid(), new.verified_by);
    new.verified_at := now();
  elsif new.review_status <> 'verified' then
    new.verified_by := null;
    new.verified_at := null;
  end if;
  return new;
end;
$$;
