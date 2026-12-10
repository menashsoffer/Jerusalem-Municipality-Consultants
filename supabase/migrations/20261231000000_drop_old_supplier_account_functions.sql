-- Part of #299: the staff side of the supplier personal area moved to the api routes
-- /supplier-accounts/invite, /decide, /revoke, /area, /link-queue, /documents/queue and
-- /documents/decide (#339, live in production; the site calls only the routes). Their rule
-- tests now run through the routes, and the parity tests are recorded route tests.
-- The private helpers the routes use (private.link_queue, private.area_accounts, ...) stay.

drop function public.invite_supplier_account(uuid, text);
drop function public.revoke_supplier_account(uuid, text);
drop function public.decide_supplier_account(uuid, boolean, text);
drop function public.supplier_area_accounts(uuid);
drop function public.supplier_link_queue();
drop function public.supplier_document_queue();
drop function public.decide_supplier_document(uuid, boolean, text, text);
