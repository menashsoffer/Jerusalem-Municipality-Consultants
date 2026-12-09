-- Part of #299: home_overview, admin_overview, record_search and catalog_snapshot are replaced
-- by the api routes /overview/home, /overview/admin, /overview/search and /catalog/snapshot
-- (#344, live in production; the site and the assistant call only the routes). Their rule
-- tests now run through the routes, and the parity tests are recorded route tests.
-- private.catalog_rows and private.catalog_suppliers served catalog_snapshot only; the route
-- builds the catalog itself. The guarded helpers of #344 (identified_suppliers, ...) stay.

drop function public.home_overview();
drop function public.admin_overview();
drop function public.record_search(text);
drop function public.catalog_snapshot(text);
drop function private.catalog_rows();
drop function private.catalog_suppliers();
