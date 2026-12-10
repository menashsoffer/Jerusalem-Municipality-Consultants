-- Part of #299: addresses_to_check, load_control and error_cases are replaced by the api
-- routes GET /admin-queues/addresses, /load-control and /errors (#380, live in production; the
-- site and the assistant call only the routes). Their rule tests now run on the private
-- functions of the same name, and the parity test is a recorded route test.

drop function public.addresses_to_check();
drop function public.load_control();
drop function public.error_cases(integer);
