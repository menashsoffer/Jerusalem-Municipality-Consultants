-- Site assistant: the Edge Function logs each turn with the secret key, which acts as
-- service_role. New public tables give service_role no insert or select by default, so the
-- first turns in production failed with "permission denied" after the model had answered.
-- The function inserts with "return=representation", which also needs select.

grant select, insert on public.assistant_turns to service_role;
