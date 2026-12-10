-- Part of #299: set_supplier_status, check_supplier_change, decide_supplier_change,
-- supplier_detail and save_supplier_membership are replaced by the api routes
-- /suppliers/status, /suppliers/check-change, /suppliers/decide-change, /suppliers/detail and
-- /suppliers/save-membership (#341, live in production; the site and the assistant call only
-- the routes). Their rule tests now run through the routes, and the parity tests are recorded
-- route tests.
-- submit_supplier_change stays: decide_kind_suggestion still calls it until that queue moves
-- to the api layer. cancel_supplier_change stays until the site switch of #472 is live.

drop function public.set_supplier_status(uuid, jsonb);
drop function public.check_supplier_change(jsonb);
drop function public.decide_supplier_change(uuid, boolean, text);
drop function public.supplier_detail(uuid);
drop function public.save_supplier_membership(jsonb);
