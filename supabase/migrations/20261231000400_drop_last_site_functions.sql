-- #489, part of #299: the last SQL functions the site called moved to api routes (#490, live in
-- production) and the site calls only the routes since #491. Their rule tests now call the
-- routes or the private functions behind them, and the parity tests are recorded route tests.
-- error_summary had no caller left (the errors screen reads admin-queues/error-cases).

drop function public.approve_profile(uuid, text, uuid, text);
drop function public.request_access_change(text, text, text, uuid, uuid, jsonb);
drop function public.decide_membership(uuid, boolean, text);
drop function public.suggest_supplier_kinds();
drop function public.decide_kind_suggestion(uuid, boolean);
drop function public.submit_supplier_change(jsonb);
drop function public.usage_summary(date, date, text);
drop function public.error_summary();
drop function public.record_usage_events(jsonb);
drop function public.record_web_telemetry(jsonb);
