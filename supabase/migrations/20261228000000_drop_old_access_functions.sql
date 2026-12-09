-- Part of #299: decide_profile, grant_role, revoke_role, decide_access_change and
-- cancel_access_change are replaced by the api routes /access/* (#341, live in production; the
-- site calls only the routes). Their rule tests now run through the routes, and the parity
-- tests are recorded route tests. approve_profile and request_access_change stay: the site
-- still calls them.

drop function public.decide_profile(uuid, text, text);
drop function public.grant_role(uuid, text, uuid);
drop function public.revoke_role(uuid);
drop function public.decide_access_change(uuid, boolean, text);
drop function public.cancel_access_change(uuid);
