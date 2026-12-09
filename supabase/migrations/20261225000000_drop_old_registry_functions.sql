-- Part of #299: the registry verification SQL functions are replaced by the api routes
-- /registries/reviews, /review and /validity (#342, live in production; the site calls only
-- the routes). Their rule tests now run on the private functions and on registry_versions,
-- and the parity test is a recorded route test. The private helpers they used stay: the
-- private registry_reviews/registry_review and the triggers still call them.

drop function public.registry_reviews();
drop function public.registry_review(uuid);
drop function public.set_registry_validity(uuid, date);
