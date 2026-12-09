-- Part of #299: decide_identifier_candidate, decide_threshold_proposal and
-- decide_category_request are replaced by the api routes POST /admin-queues/*/decide (#379,
-- live in production; the site and the assistant call only the routes). Their rule tests now
-- run through the routes, and the parity tests are recorded route tests. The decide policies
-- and check_decision triggers the routes rely on stay.

drop function public.decide_identifier_candidate(uuid, boolean);
drop function public.decide_threshold_proposal(uuid, boolean, text);
drop function public.decide_category_request(uuid, text, text, uuid);
