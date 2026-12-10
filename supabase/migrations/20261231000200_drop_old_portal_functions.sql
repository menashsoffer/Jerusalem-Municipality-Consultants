-- #487, part of #299: the supplier portal moved to the api routes under /portal (live in
-- production; the site calls only the routes since #486). The rule tests now run through the
-- routes, and the parity tests are recorded route tests.
-- save_answer and portal_open_approach were left for portal_answer_approach alone (#456).

drop function public.portal_me();
drop function public.portal_find_supplier(text, text);
drop function public.portal_request_link(jsonb);
drop function public.portal_accept_invite(uuid);
drop function public.portal_supplier(uuid);
drop function public.portal_changes(uuid);
drop function public.portal_propose_change(jsonb);
drop function public.portal_documents(uuid);
drop function public.portal_save_document(jsonb);
drop function public.portal_members(uuid);
drop function public.portal_invite_member(jsonb);
drop function public.portal_cancel_invite(uuid);
drop function public.portal_remove_member(uuid);
drop function public.portal_approaches(uuid);
drop function public.portal_answer_approach(jsonb);
drop function public.portal_withdraw_answer(uuid);
drop function public.cancel_supplier_change(uuid);

drop function private.save_answer(public.supplier_approaches, jsonb, date);
drop function private.portal_open_approach(text);
