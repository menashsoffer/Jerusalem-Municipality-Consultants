-- The procurement and payment guide ("חשבות בקליק", issue #496): the processes, steps and links
-- of the Excel tool "הכלי המחשובי" (19.3.2023), for the guide pages and the assistant. The
-- content is the same for every member, so every member reads it. Nobody writes it from the
-- site: it changes only by a migration generated with scripts/guide_content.py.
--
-- verification: 'extracted' = read from the file as it is; 'decided' = a default or a decision
-- of Menash that the content owner has not confirmed yet; 'unverified' = not checked. Amounts
-- (has_amount) date from 19.3.2023 and were not checked against today.

create table public.guide_parties (
  id smallint primary key,
  name text not null unique check (length(name) between 1 and 200),
  color text not null check (color ~ '^#[0-9A-F]{6}$')
);

create table public.guide_processes (
  id smallint primary key,
  title text not null unique check (length(title) between 1 and 200),
  subtitle text check (length(subtitle) <= 300),
  hidden_in_source boolean not null default false
);

create table public.guide_menu_items (
  id smallint primary key,
  menu text not null check (menu in ('home', 'other-suppliers', 'expert-consultant', 'tab')),
  label text not null check (length(label) between 1 and 200),
  sort smallint not null,
  process_id smallint references public.guide_processes (id),
  target_menu text check (target_menu in ('other-suppliers', 'expert-consultant')),
  url text check (url ~ '^https?://' and length(url) <= 1000),
  check (num_nonnulls(process_id, target_menu, url) = 1)
);
create index guide_menu_items_process_idx on public.guide_menu_items (process_id);

create table public.guide_steps (
  id integer primary key,
  process_id smallint not null references public.guide_processes (id),
  source_shape text not null check (length(source_shape) <= 50),
  source_row integer not null,
  source_col integer not null,
  kind text not null
    check (kind in ('step', 'signatures', 'amount_tier', 'reference', 'entry', 'end', 'note',
      'title')),
  body text not null check (length(body) between 1 and 2000),
  party_id smallint references public.guide_parties (id),
  popup text check (length(popup) <= 4000),
  has_amount boolean not null default false,
  verification text not null check (verification in ('extracted', 'decided', 'unverified'))
);
create index guide_steps_process_idx on public.guide_steps (process_id);
create index guide_steps_party_idx on public.guide_steps (party_id);

-- An arrow or line between two steps. An end the inventory could not attach to a shape is null.
create table public.guide_transitions (
  id integer primary key,
  process_id smallint not null references public.guide_processes (id),
  from_step integer references public.guide_steps (id),
  to_step integer references public.guide_steps (id),
  verification text not null check (verification in ('extracted', 'decided', 'unverified'))
);
create index guide_transitions_process_idx on public.guide_transitions (process_id);
create index guide_transitions_from_idx on public.guide_transitions (from_step);
create index guide_transitions_to_idx on public.guide_transitions (to_step);

-- A document, system or site a step points to, or the process a step moves on to.
create table public.guide_links (
  id integer primary key,
  step_id integer not null references public.guide_steps (id),
  kind text not null check (kind in ('document', 'internal', 'portal', 'external', 'process')),
  url text check (length(url) <= 1000),
  target_process_id smallint references public.guide_processes (id),
  check ((kind = 'process') = (target_process_id is not null)),
  check ((kind = 'process') <> (url is not null))
);
create index guide_links_step_idx on public.guide_links (step_id);
create index guide_links_process_idx on public.guide_links (target_process_id);

-- The documents a new supplier brings, by supplier kind (process "פתיחת ספק חדש").
create table public.guide_supplier_documents (
  id smallint primary key,
  requirement text not null check (length(requirement) between 1 and 300),
  licensed_dealer boolean not null,
  exempt_dealer boolean not null,
  nonprofit boolean not null
);

do $$
declare
  name text;
begin
  foreach name in array array['guide_parties', 'guide_processes', 'guide_menu_items',
    'guide_steps', 'guide_transitions', 'guide_links', 'guide_supplier_documents']
  loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from public, anon, authenticated', name);
    execute format('grant select on public.%I to authenticated', name);
    execute format('create policy %I on public.%I for select to authenticated '
      || 'using ((select private.is_member()))', name || '_read', name);
  end loop;
end $$;
