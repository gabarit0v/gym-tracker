-- Gym tracker: shared exercise library + roles.
-- Run once in Supabase Dashboard -> SQL Editor. Replace the two emails at the bottom first.

create table if not exists public.app_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member'))
);
alter table public.app_users enable row level security;
drop policy if exists "read own role" on public.app_users;
create policy "read own role" on public.app_users
  for select to authenticated using (user_id = auth.uid());
grant select on public.app_users to authenticated;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.app_users where user_id = auth.uid()
$$;
revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

create table if not exists public.shared_exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  muscle text not null,
  equipment text not null,
  notes text,
  sets int,
  rep_min int,
  rep_max int,
  rest_sec int,
  weight_step numeric,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists shared_exercises_name_key
  on public.shared_exercises (lower(name));
alter table public.shared_exercises enable row level security;

drop policy if exists "members read" on public.shared_exercises;
create policy "members read" on public.shared_exercises
  for select to authenticated using (public.my_role() is not null);
drop policy if exists "owner and admin insert" on public.shared_exercises;
create policy "owner and admin insert" on public.shared_exercises
  for insert to authenticated with check (public.my_role() in ('owner', 'admin'));
drop policy if exists "owner update" on public.shared_exercises;
create policy "owner update" on public.shared_exercises
  for update to authenticated using (public.my_role() = 'owner') with check (public.my_role() = 'owner');
drop policy if exists "owner delete" on public.shared_exercises;
create policy "owner delete" on public.shared_exercises
  for delete to authenticated using (public.my_role() = 'owner');

grant select, insert, update, delete on public.shared_exercises to authenticated;

-- Roles: owner changes the library, admin adds to it, member reads it and uses the feed (see social.sql).
-- Roles by email (users must already exist in Authentication -> Users).
insert into public.app_users (user_id, role)
  select id, 'owner' from auth.users where email = 'OWNER_EMAIL'
  on conflict (user_id) do update set role = excluded.role;
insert into public.app_users (user_id, role)
  select id, 'admin' from auth.users where email = 'ADMIN_EMAIL'
  on conflict (user_id) do update set role = excluded.role;

-- A new member (friend). First create the person in Authentication -> Users -> Add user (Auto Confirm),
-- then run these three lines without the dashes at the start, with the real email:
-- insert into public.app_users (user_id, role)
--   select id, 'member' from auth.users where email = 'MEMBER_EMAIL'
--   on conflict (user_id) do update set role = excluded.role;
