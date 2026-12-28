-- 20270102000100 left out one registry number because it was accepted together with others.
-- Menash then decided on that number itself: verified (28.12.2026, #546).
-- Runs only where the number exists: an update of no rows would still renew the catalog version.
do $$
declare
  number_id uuid;
  accepted_by uuid;
begin
  select i.id, c.decided_by into number_id, accepted_by
  from public.identifier_candidates c
  join public.supplier_identifiers i on i.id = c.identifier_id
  where c.status = 'accepted'
    and c.decided_by is not null
    and c.scheme = 'company'
    and c.value = '514698349'
    and c.source = 'companies_registrar'
    and i.review_status = 'needs_review';
  if number_id is not null then
    update public.supplier_identifiers
    set review_status = 'verified', verified_by = accepted_by
    where id = number_id;
  end if;
end;
$$;
