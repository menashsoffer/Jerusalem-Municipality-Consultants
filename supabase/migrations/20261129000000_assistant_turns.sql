-- Site assistant, stage 1a: a log of each assistant turn and the quota check that runs before
-- every model call. Question and answer text is kept 90 days (Menash's decision 5); tokens and
-- cost are kept for good.
--
-- Retention: pg_cron is not used in this project, so nothing is scheduled here. Run
-- `select private.assistant_purge_old_text();` once a day from an external scheduler with the
-- service role (or by hand). Users cannot call it.

create table public.assistant_turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  model text not null,
  question text,
  answer text,
  tools text[] not null default '{}',
  input_tokens integer not null default 0,
  cached_input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null default 0
);
create index assistant_turns_user_created on public.assistant_turns (user_id, created_at);

alter table public.assistant_turns enable row level security;
revoke all on public.assistant_turns from public, anon, authenticated;
grant select, insert on public.assistant_turns to authenticated;

create policy assistant_turns_select on public.assistant_turns for select to authenticated
  using (user_id = auth.uid() or private.has_role(array['admin']));
create policy assistant_turns_insert on public.assistant_turns for insert to authenticated
  with check (user_id = auth.uid());

-- One row: the site monthly cap in USD (100 ILS = 27 USD) and the daily turns per user.
create table private.assistant_settings (
  singleton boolean primary key default true check (singleton),
  monthly_cap_usd numeric(10, 6) not null default 27,
  daily_turn_limit integer not null default 50
);
insert into private.assistant_settings default values;
revoke all on table private.assistant_settings from public, anon, authenticated;

create or replace function private.assistant_purge_old_text()
returns void language sql volatile security definer set search_path = '' as $$
  update public.assistant_turns set question = null, answer = null
  where created_at < now() - interval '90 days' and (question is not null or answer is not null)
$$;

revoke all on function private.assistant_purge_old_text() from public, anon, authenticated;

create or replace function public.assistant_quota()
returns table (allowed boolean, reason text, used_today integer, month_cost_usd numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  s private.assistant_settings;
  zone constant text := 'Asia/Jerusalem';
  today date := (now() at time zone zone)::date;
  used integer;
  cost numeric;
begin
  if not (private.is_admin() or private.is_member()) then
    raise exception 'Only active members use the assistant' using errcode = '42501';
  end if;
  select * into s from private.assistant_settings;
  select count(*) into used from public.assistant_turns t
    where t.user_id = auth.uid() and (t.created_at at time zone zone)::date = today;
  select coalesce(sum(t.cost_usd), 0) into cost from public.assistant_turns t
    where (t.created_at at time zone zone)::date >= date_trunc('month', today)::date;
  allowed := false;
  used_today := used;
  month_cost_usd := cost;
  if not private.has_role(array['admin']) then
    reason := 'role';
  elsif cost >= s.monthly_cap_usd then
    reason := 'monthly_cap';
  elsif used >= s.daily_turn_limit then
    reason := 'daily_limit';
  else
    allowed := true;
  end if;
  return next;
end
$$;

revoke all on function public.assistant_quota() from public, anon;
grant execute on function public.assistant_quota() to authenticated;
