-- The numbers an admin accepted one by one from the registries, before the rule of
-- 20270102000000, become verified (Menash, 28.12.2026, #529). Three kinds stay unverified,
-- because accepting them was not a decision on that one number:
--   * the numbers of the pool file, accepted all at once;
--   * a registry number that was accepted in the same moment as others;
--   * a supplier with two accepted numbers of one kind: at most one of them can be right.
-- A migration has no signed-in user, so the guard keeps the verified_by given here.
-- Runs only where such a number exists: an update of no rows would still renew the catalog version.
do $$
declare
  numbers uuid[];
begin
  select array_agg(c.identifier_id) into numbers
  from public.identifier_candidates c
  join public.supplier_identifiers i on i.id = c.identifier_id
  where c.status = 'accepted'
    and c.decided_by is not null
    and c.source in ('companies_registrar', 'nonprofits_registrar', 'guidestar')
    and i.review_status = 'needs_review'
    and not exists (
      select 1 from public.identifier_candidates other
      where other.id <> c.id
        and other.status = 'accepted'
        and (other.decided_at = c.decided_at
          or (other.supplier_id = c.supplier_id and other.scheme = c.scheme
            and other.value <> c.value))
    );
  if numbers is not null then
    update public.supplier_identifiers i
    set review_status = 'verified', verified_by = c.decided_by
    from public.identifier_candidates c
    where c.identifier_id = i.id and c.status = 'accepted' and i.id = any (numbers);
  end if;
end;
$$;
