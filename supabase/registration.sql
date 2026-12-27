-- Hevy Pro: sign-up with the owner's approval.
-- Run in Supabase Dashboard -> SQL Editor AFTER social.sql. Safe to run again: data is kept.
-- A new person gets a login but no role, and without a role every table is closed (see my_role()).
-- Only the Edge Functions "register" and "admin" write here. "Allow new users to sign up" stays OFF.
-- Checked by supabase/registration_check.sql (run it after this file and backups.sql).

-- ---------- Tables ----------
create table if not exists public.signup_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_.]{3,20}$'),
  display_name text not null default '' check (char_length(display_name) <= 40),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- two people cannot wait for the same nick
create unique index if not exists signup_requests_username_key on public.signup_requests (lower(username)) where status = 'pending';

-- One row per attempt and counter. The address and the email are kept only as a keyed hash, for one day.
create table if not exists public.signup_attempts (
  id bigint generated always as identity primary key,
  key text not null check (char_length(key) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists signup_attempts_idx on public.signup_attempts (key, created_at);

-- ---------- Access rules (RLS) ----------
alter table public.signup_requests enable row level security;
alter table public.signup_attempts enable row level security; -- no rules at all: nobody reads or writes it from the app
revoke all on public.signup_requests, public.signup_attempts from public, anon, authenticated;
grant select on public.signup_requests to authenticated;

drop policy if exists "owner and the person read a request" on public.signup_requests;
create policy "owner and the person read a request" on public.signup_requests
  for select to authenticated using (user_id = (select auth.uid()) or (select public.my_role()) = 'owner');

-- ---------- For the function "register" ----------
-- Counts the attempt and answers: ok, limit (too many attempts), full (too many people wait), taken (the nick is in use).
create or replace function public.signup_start(ip_key text, email_key text, wanted text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  per_ip constant int := 10;    -- attempts per hour from one address (friends may share one Wi-Fi)
  per_email constant int := 5;  -- attempts per hour with one email
  per_all constant int := 60;   -- attempts per hour from everybody together
  max_waiting constant int := 30;
  since timestamptz := now() - interval '1 hour';
begin
  perform pg_advisory_xact_lock(hashtext('signup')); -- one at a time, so that the counters cannot be outrun
  delete from public.signup_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.signup_attempts a where a.key = 'ip:' || ip_key and a.created_at > since) >= per_ip
    or (select count(*) from public.signup_attempts a where a.key = 'mail:' || email_key and a.created_at > since) >= per_email
    or (select count(*) from public.signup_attempts a where a.key like 'ip:%' and a.created_at > since) >= per_all
  then return 'limit'; end if;
  insert into public.signup_attempts (key) values ('ip:' || ip_key), ('mail:' || email_key);
  if (select count(*) from public.signup_requests r where r.status = 'pending') >= max_waiting then return 'full'; end if;
  if exists (select 1 from public.profiles p where lower(p.username) = lower(wanted))
    or exists (select 1 from public.signup_requests r where r.status = 'pending' and lower(r.username) = lower(wanted))
  then return 'taken'; end if;
  return 'ok';
end $$;

create or replace function public.signup_save(person uuid, nick text, name text) returns void
language sql security definer set search_path = '' as $$
  insert into public.signup_requests (user_id, username, display_name) values (person, nick, name)
$$;

-- ---------- For the function "admin" ----------
create or replace function public.signup_list() returns table (user_id uuid, username text, display_name text, created_at timestamptz, email text)
language sql stable security definer set search_path = '' as $$
  select r.user_id, r.username, r.display_name, r.created_at, u.email::text
  from public.signup_requests r join auth.users u on u.id = r.user_id
  where r.status = 'pending' order by r.created_at
$$;

create or replace function public.member_list() returns table (user_id uuid, username text, role text, email text)
language sql stable security definer set search_path = '' as $$
  select a.user_id, p.username, a.role, u.email::text
  from public.app_users a join auth.users u on u.id = a.user_id left join public.profiles p on p.user_id = a.user_id
  order by a.role desc, lower(p.username)
$$;

-- Role and profile appear together. False: there is no such request any more.
create or replace function public.signup_approve(person uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r public.signup_requests;
begin
  update public.signup_requests q set status = 'approved', decided_at = now()
    where q.user_id = person and q.status = 'pending' returning * into r;
  if not found then return false; end if;
  insert into public.app_users (user_id, role) values (person, 'member') on conflict (user_id) do nothing;
  -- if somebody took the nick meanwhile, the person picks another one in the app
  insert into public.profiles (user_id, username, display_name) values (person, r.username, r.display_name) on conflict do nothing;
  return true;
end $$;

-- Rejecting deletes the login, so it is allowed only for somebody who waits and has no role.
create or replace function public.signup_can_reject(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.signup_requests r where r.user_id = person and r.status = 'pending')
    and not exists (select 1 from public.app_users a where a.user_id = person)
$$;

-- Only between admin and member: the owner cannot be made or removed from the app.
create or replace function public.member_set_role(person uuid, new_role text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if new_role is null or new_role not in ('admin', 'member') then return false; end if;
  update public.app_users a set role = new_role where a.user_id = person and a.role <> 'owner';
  return found;
end $$;

-- ---------- Who may call the functions ----------
revoke all on function
  public.signup_start(text, text, text), public.signup_save(uuid, text, text), public.signup_list(), public.member_list(),
  public.signup_approve(uuid), public.signup_can_reject(uuid), public.member_set_role(uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.signup_start(text, text, text), public.signup_save(uuid, text, text), public.signup_list(), public.member_list(),
  public.signup_approve(uuid), public.signup_can_reject(uuid), public.member_set_role(uuid, text)
  to service_role;

notify pgrst, 'reload schema';
