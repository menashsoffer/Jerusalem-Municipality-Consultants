-- #456 (part 2 of #337): the engagement request and approach SQL functions are replaced by
-- the api routes /engagements/* and /approaches/* (live in production; the site and the
-- assistant call only the routes, and #455 moved every rule test onto the routes).
-- Both overloads of record_supplier_approaches go: the three-argument one is the original
-- from 20261117060000, kept beside the four-argument one since 20261123180000.

drop function public.create_engagement_request(jsonb);
drop function public.update_engagement_request(uuid, jsonb);
drop function public.cancel_engagement_request(uuid, text);
drop function public.record_supplier_approaches(uuid, uuid[], text);
drop function public.record_supplier_approaches(uuid, uuid[], text, text);
drop function public.request_approaches(uuid);
drop function public.record_approach_answer(jsonb);
drop function public.extend_approach_deadline(uuid, text, text);
drop function public.last_approaches(uuid[]);
drop function public.award_engagement_request(uuid, uuid, text);

-- Helpers that only the functions above called. Every other private helper they used
-- (request_closed, approach_sealed, save_answer, request_unit, in_unit, ...) still serves
-- the portal functions, triggers, policies or the api routes.
drop function private.request_status_for_change(uuid);
drop function private.require_request_editor(uuid);
drop function private.approach_deadline(text, date);
drop function private.sealed_json(public.approach_responses, boolean);
