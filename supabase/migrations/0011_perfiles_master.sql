-- This app's first and only role/permission differentiation: a `perfiles`
-- table with an `es_master` flag, auto-provisioned for every new
-- `auth.users` row. Every other table/action in this app stays identical
-- across all authenticated users; later tasks gate exactly one action
-- (creating new login accounts) on `perfiles.es_master`.
--
-- This also completes the follow-up parked at the bottom of
-- 0005_security_hardening.sql: stop exposing `auth.users` via a view and
-- replace it with a `public.perfiles` table populated by a trigger and
-- protected by its own RLS policy.

create table perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  es_master boolean not null default false,
  created_at timestamptz not null default now()
);

alter table perfiles enable row level security;

-- Read-only via the API: every authenticated user can check whether
-- *anyone* is master (needed so the UI can decide whether to show the
-- "crear usuario" link for the current session), but nobody can write
-- through RLS — only the trigger below (running as postgres) and manual
-- database edits touch this table.
create policy "authenticated_read_perfiles" on perfiles
  for select using (auth.role() = 'authenticated');
grant select on perfiles to authenticated, service_role;

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.perfiles (id, es_master)
  values (new.id, false)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill: the trigger above only provisions perfiles rows for auth.users
-- rows inserted AFTER this migration applies. Any real deployment already
-- has at least one pre-existing account (the very account meant to become
-- master), so without this backfill, docs/superpowers/marcar-master.md's
-- `update perfiles set es_master = true where id = (...)` would silently
-- affect 0 rows — there'd be no perfiles row to update yet.
insert into public.perfiles (id)
select id from auth.users
on conflict (id) do nothing;
