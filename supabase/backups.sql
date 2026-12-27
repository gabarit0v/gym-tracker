-- Hevy Pro: private backups of the phone. Run in SQL Editor AFTER social.sql. Safe to run again: data is kept.
-- Everybody reads and writes only their own rows. The last 3 are kept, one per day: a newer copy of the same day
-- replaces the older one, so three quick saves in a row cannot push out the good copies.
-- Checked by supabase/registration_check.sql.

create or replace function public.backups_to_keep() returns int
language sql immutable set search_path = '' as $$ select 3 $$;

create table if not exists public.backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null, -- the day on the phone
  updated_at timestamptz not null default now(),
  version int not null,
  workouts int not null default 0 check (workouts >= 0),
  -- how it was encrypted (salt, iv, rounds), without the password. Empty: not encrypted
  crypto jsonb check (crypto is null or (jsonb_typeof(crypto) = 'object' and octet_length(crypto::text) <= 1000)),
  payload text not null check (octet_length(payload) between 1 and 5242880),
  size int generated always as (octet_length(payload)) stored,
  unique (user_id, day)
);
create index if not exists backups_user_idx on public.backups (user_id, updated_at desc);

create or replace function public.touch_backup() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists backup_updated on public.backups;
create trigger backup_updated before insert or update on public.backups for each row execute function public.touch_backup();

create or replace function public.trim_backups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.backups b where b.user_id = new.user_id and b.id not in (
    select k.id from public.backups k where k.user_id = new.user_id order by k.id = new.id desc, k.updated_at desc, k.day desc limit public.backups_to_keep()
  );
  return null;
end $$;
drop trigger if exists backup_trim on public.backups;
create trigger backup_trim after insert on public.backups for each row execute function public.trim_backups();

alter table public.backups enable row level security;
revoke all on public.backups from public, anon, authenticated;
grant select, delete on public.backups to authenticated;
grant insert (user_id, day, version, workouts, crypto, payload), update (user_id, day, version, workouts, crypto, payload) on public.backups to authenticated;

drop policy if exists "read own backups" on public.backups;
create policy "read own backups" on public.backups
  for select to authenticated using (user_id = (select auth.uid()) and (select public.my_role()) is not null);
drop policy if exists "save own backups" on public.backups;
create policy "save own backups" on public.backups
  for insert to authenticated with check (user_id = (select auth.uid()) and (select public.my_role()) is not null);
drop policy if exists "replace own backups" on public.backups;
create policy "replace own backups" on public.backups
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.my_role()) is not null)
  with check (user_id = (select auth.uid()));
drop policy if exists "delete own backups" on public.backups;
create policy "delete own backups" on public.backups
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on function public.backups_to_keep(), public.touch_backup(), public.trim_backups() from public, anon, authenticated;

notify pgrst, 'reload schema';
