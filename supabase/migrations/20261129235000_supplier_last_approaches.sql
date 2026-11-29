-- The last time each supplier was approached, by any unit (spreading work between
-- suppliers, engagement-shortlist). Staff can read only their own unit's approaches, so
-- this view runs as its owner and hands members just the supplier and the date: no
-- request, unit or answer (moved from last_approaches to the api function, issue #308).
create view public.supplier_last_approaches with (security_barrier) as
select a.supplier_id, max(a.approached_on) as last_on
from public.supplier_approaches a
where private.is_member() or private.has_role(array['auditor'])
group by a.supplier_id;
revoke all on public.supplier_last_approaches from public, anon, authenticated;
grant select on public.supplier_last_approaches to authenticated;
