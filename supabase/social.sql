-- Hevy Pro: profiles, follows, posts with photos, likes, comments, training history for comparing.
-- Run in Supabase Dashboard -> SQL Editor AFTER schema.sql. Safe to run again: data is kept.
-- Who sees what is decided here, on the server. The app cannot get around these rules.
-- Checked by supabase/social_check.sql (run it after this file).

-- ---------- Roles ----------
-- member: reads the exercise library, publishes workouts, follows people. Cannot change the library.
alter table public.app_users drop constraint if exists app_users_role_check;
alter table public.app_users add constraint app_users_role_check check (role in ('owner', 'admin', 'member'));

-- ---------- Settings ----------
-- How long posts live. The same number is POST_RETENTION_DAYS in src/cloud/social.ts.
create or replace function public.post_retention_days() returns int
language sql immutable set search_path = '' as $$ select 30 $$;

-- ---------- Tables ----------
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_.]{3,20}$'),
  display_name text not null default '' check (char_length(display_name) <= 40),
  bio text not null default '' check (char_length(bio) <= 200),
  avatar_path text check (avatar_path is null or avatar_path ~ ('^' || user_id::text || '/[A-Za-z0-9-]+\.(webp|jpg)$')),
  is_private boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_key on public.profiles (lower(username));

create table if not exists public.follows (
  follower_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  followee_id uuid not null references public.profiles (user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists follows_followee_idx on public.follows (followee_id, status);

-- photos may only point into the folder of this very post
create or replace function public.photo_paths_ok(paths text[], owner uuid, post uuid) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(paths) <= 4
    and not exists (
      select 1 from unnest(paths) p
      where p is null or p !~ ('^' || owner::text || '/' || post::text || '/[1-4]\.(webp|jpg)$')
    )
$$;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  started_at timestamptz not null,
  duration_min int not null default 0 check (duration_min between 0 and 1440),
  title text not null check (char_length(title) between 1 and 80),
  notes text not null default '' check (char_length(notes) <= 1000),
  -- snapshot of the workout: exercises, sets, records, tonnage
  summary jsonb not null check (
    octet_length(summary::text) <= 100000
    and coalesce(jsonb_typeof(summary -> 'volume') = 'number', false)
    and coalesce(jsonb_typeof(summary -> 'exercises') = 'array', false)
  ),
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint posts_photo_paths_check check (public.photo_paths_ok(photo_paths, user_id, id))
);
-- 'all' = everybody who may see this person, 'followers' = accepted followers only, even when the profile is open
alter table public.posts add column if not exists visibility text not null default 'all' check (visibility in ('all', 'followers'));
create index if not exists posts_user_idx on public.posts (user_id, created_at desc);
create index if not exists posts_created_idx on public.posts (created_at desc);

create table if not exists public.likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

-- ---------- Who may see what ----------
-- "security definer" lets a function look into tables past their rules, so it answers only yes or no.

-- The one rule of visibility: yourself, an open profile, or an accepted follow.
create or replace function public.can_see_user(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_role() is not null and (
    target = auth.uid()
    or exists (select 1 from public.profiles p where p.user_id = target and not p.is_private)
    or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = target and f.status = 'accepted')
  )
$$;

-- myself, or a person whose accepted follower I am
create or replace function public.i_follow(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select target = auth.uid()
    or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = target and f.status = 'accepted')
$$;

create or replace function public.post_is_fresh(created timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select created > now() - make_interval(days => public.post_retention_days())
$$;

create or replace function public.can_see_post(post uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = post and public.post_is_fresh(p.created_at) and public.can_see_user(p.user_id)
    and (p.visibility = 'all' or public.i_follow(p.user_id)))
$$;

create or replace function public.is_my_post(post uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = post and p.user_id = auth.uid())
$$;

-- a photo is visible to those who see the post it belongs to
create or replace function public.can_see_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = case when split_part(path, '/', 2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(path, '/', 2)::uuid end
      and path = any (p.photo_paths)
      and public.can_see_post(p.id)
  )
$$;

-- Numbers for a profile. Followers are public inside the app, workouts only for those who see the posts.
create or replace function public.profile_stats(target uuid)
returns table (followers int, following int, workouts int, volume numeric)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*)::int from public.follows f where f.followee_id = target and f.status = 'accepted'),
    (select count(*)::int from public.follows f where f.follower_id = target and f.status = 'accepted'),
    case when public.can_see_user(target) then (select count(*)::int from public.posts p where p.user_id = target and public.post_is_fresh(p.created_at) and (p.visibility = 'all' or public.i_follow(target))) end,
    case when public.can_see_user(target) then (select coalesce(sum((p.summary ->> 'volume')::numeric), 0) from public.posts p where p.user_id = target and public.post_is_fresh(p.created_at) and (p.visibility = 'all' or public.i_follow(target))) end
  where public.my_role() is not null
$$;

-- ---------- Training history ----------
-- One row per person who agreed to show the whole history: weekly numbers, programs and past sets.
-- The phone keeps it up to date. Unlike posts it is not deleted after 30 days. Personal notes are not in it.
create table if not exists public.training (
  user_id uuid primary key default auth.uid() references public.profiles (user_id) on delete cascade,
  overview jsonb not null check (jsonb_typeof(overview) = 'object' and octet_length(overview::text) <= 300000),
  history jsonb not null check (jsonb_typeof(history) = 'object' and octet_length(history::text) <= 3000000),
  updated_at timestamptz not null default now()
);
create or replace function public.touch_training() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists training_updated on public.training;
create trigger training_updated before insert or update on public.training for each row execute function public.touch_training();

-- ---------- Follow requests ----------
-- The server sets the status, whatever the app sends: open profile = accepted, private = a request.
create or replace function public.set_follow_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.status := case when (select p.is_private from public.profiles p where p.user_id = new.followee_id) then 'pending' else 'accepted' end;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists follow_status on public.follows;
create trigger follow_status before insert on public.follows for each row execute function public.set_follow_status();

-- a profile that becomes open accepts everybody who was waiting
create or replace function public.accept_waiting() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.follows set status = 'accepted' where followee_id = new.user_id and status = 'pending';
  return null;
end $$;
drop trigger if exists profile_opened on public.profiles;
create trigger profile_opened after update of is_private on public.profiles
  for each row when (old.is_private and not new.is_private) execute function public.accept_waiting();

-- ---------- Access rules (RLS) ----------
alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.training enable row level security;

-- Start from nothing, then allow exactly what the app needs. Columns left out cannot be written:
-- created_at (or posts would outlive the retention time) and the status of a new follow.
revoke all on public.profiles, public.follows, public.posts, public.likes, public.comments, public.training from public, anon, authenticated;
grant select on public.profiles, public.follows, public.posts, public.likes, public.comments, public.training to authenticated;
grant insert (user_id, username, display_name, bio, avatar_path, is_private) on public.profiles to authenticated;
grant update (username, display_name, bio, avatar_path, is_private) on public.profiles to authenticated;
grant insert (follower_id, followee_id) on public.follows to authenticated;
grant update (status) on public.follows to authenticated;
grant insert (id, user_id, started_at, duration_min, title, notes, summary, photo_paths, visibility) on public.posts to authenticated;
grant insert (post_id, user_id) on public.likes to authenticated;
grant insert (post_id, user_id, text) on public.comments to authenticated;
grant insert (user_id, overview, history), update (user_id, overview, history) on public.training to authenticated;
grant delete on public.follows, public.posts, public.likes, public.comments, public.training to authenticated;
grant select, delete on public.posts to service_role; -- the nightly cleanup

drop policy if exists "members read profiles" on public.profiles;
create policy "members read profiles" on public.profiles
  for select to authenticated using ((select public.my_role()) is not null);
drop policy if exists "create own profile" on public.profiles;
create policy "create own profile" on public.profiles
  for insert to authenticated with check (user_id = (select auth.uid()) and (select public.my_role()) is not null);
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.my_role()) is not null)
  with check (user_id = (select auth.uid()));

-- both sides see their follow; others see it when they can see both people
drop policy if exists "read follows" on public.follows;
create policy "read follows" on public.follows
  for select to authenticated using (
    (select public.my_role()) is not null and (
      (select auth.uid()) in (follower_id, followee_id)
      or (status = 'accepted' and public.can_see_user(follower_id) and public.can_see_user(followee_id))
    )
  );
drop policy if exists "follow by myself" on public.follows;
create policy "follow by myself" on public.follows
  for insert to authenticated with check (follower_id = (select auth.uid()) and (select public.my_role()) is not null);
drop policy if exists "owner of the profile accepts" on public.follows;
create policy "owner of the profile accepts" on public.follows
  for update to authenticated
  using (followee_id = (select auth.uid()) and (select public.my_role()) is not null)
  with check (followee_id = (select auth.uid()) and status = 'accepted');
drop policy if exists "either side ends a follow" on public.follows;
create policy "either side ends a follow" on public.follows
  for delete to authenticated using ((select auth.uid()) in (follower_id, followee_id));

drop policy if exists "read visible posts" on public.posts;
create policy "read visible posts" on public.posts
  for select to authenticated using (
    public.post_is_fresh(created_at) and public.can_see_user(user_id) and (visibility = 'all' or public.i_follow(user_id))
  );
drop policy if exists "publish own posts" on public.posts;
create policy "publish own posts" on public.posts
  for insert to authenticated with check (user_id = (select auth.uid()) and (select public.my_role()) is not null);
drop policy if exists "delete own posts" on public.posts;
create policy "delete own posts" on public.posts
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "read likes of visible posts" on public.likes;
create policy "read likes of visible posts" on public.likes
  for select to authenticated using (public.can_see_post(post_id));
drop policy if exists "like by myself" on public.likes;
create policy "like by myself" on public.likes
  for insert to authenticated with check (user_id = (select auth.uid()) and public.can_see_post(post_id));
drop policy if exists "take back own like" on public.likes;
create policy "take back own like" on public.likes
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "read comments of visible posts" on public.comments;
create policy "read comments of visible posts" on public.comments
  for select to authenticated using (public.can_see_post(post_id));
drop policy if exists "comment by myself" on public.comments;
create policy "comment by myself" on public.comments
  for insert to authenticated with check (user_id = (select auth.uid()) and public.can_see_post(post_id));
drop policy if exists "delete own comment or under own post" on public.comments;
create policy "delete own comment or under own post" on public.comments
  for delete to authenticated using (user_id = (select auth.uid()) or public.is_my_post(post_id));

-- the same people who see the posts
drop policy if exists "read visible training" on public.training;
create policy "read visible training" on public.training
  for select to authenticated using (public.can_see_user(user_id));
drop policy if exists "share own training" on public.training;
create policy "share own training" on public.training
  for insert to authenticated with check (user_id = (select auth.uid()) and (select public.my_role()) is not null);
drop policy if exists "update own training" on public.training;
create policy "update own training" on public.training
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.my_role()) is not null)
  with check (user_id = (select auth.uid()));
drop policy if exists "stop sharing own training" on public.training;
create policy "stop sharing own training" on public.training
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------- Ready-made lists for the app ----------
-- security_invoker: a view obeys the rules of the person who reads it.
drop view if exists public.post_cards;
create view public.post_cards with (security_invoker = true) as
  select p.id, p.user_id, p.started_at, p.duration_min, p.title, p.notes, p.summary, p.photo_paths, p.created_at, p.visibility,
    a.username, a.display_name, a.avatar_path,
    (select count(*)::int from public.likes l where l.post_id = p.id) as like_count,
    (select count(*)::int from public.comments c where c.post_id = p.id) as comment_count,
    exists (select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked,
    (p.user_id = auth.uid() or exists (
      select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = p.user_id and f.status = 'accepted'
    )) as in_feed
  from public.posts p join public.profiles a on a.user_id = p.user_id;

drop view if exists public.follow_cards;
create view public.follow_cards with (security_invoker = true) as
  select f.follower_id, f.followee_id, f.status, f.created_at,
    a.username as follower_username, a.display_name as follower_name, a.avatar_path as follower_avatar,
    b.username as followee_username, b.display_name as followee_name, b.avatar_path as followee_avatar
  from public.follows f
  join public.profiles a on a.user_id = f.follower_id
  join public.profiles b on b.user_id = f.followee_id;

drop view if exists public.comment_cards;
create view public.comment_cards with (security_invoker = true) as
  select c.id, c.post_id, c.user_id, c.text, c.created_at, a.username, a.display_name, a.avatar_path
  from public.comments c join public.profiles a on a.user_id = c.user_id;

revoke all on public.post_cards, public.follow_cards, public.comment_cards from public, anon, authenticated;
grant select on public.post_cards, public.follow_cards, public.comment_cards to authenticated;

-- ---------- Photos ----------
-- Both buckets are private: files open only by temporary signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('posts', 'posts', false, 2097152, array['image/webp', 'image/jpeg']),
  ('avatars', 'avatars', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "posts: upload to own folder" on storage.objects;
create policy "posts: upload to own folder" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'posts' and (select public.my_role()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[1-4]\.(webp|jpg)$'
  );
drop policy if exists "posts: see photos of visible posts" on storage.objects;
create policy "posts: see photos of visible posts" on storage.objects
  for select to authenticated using (
    bucket_id = 'posts' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.can_see_photo(name))
  );
drop policy if exists "posts: delete from own folder" on storage.objects;
create policy "posts: delete from own folder" on storage.objects
  for delete to authenticated using (bucket_id = 'posts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "avatars: upload to own folder" on storage.objects;
create policy "avatars: upload to own folder" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars' and (select public.my_role()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9-]+\.(webp|jpg)$'
  );
drop policy if exists "avatars: members see" on storage.objects;
create policy "avatars: members see" on storage.objects
  for select to authenticated using (bucket_id = 'avatars' and (select public.my_role()) is not null);
drop policy if exists "avatars: delete from own folder" on storage.objects;
create policy "avatars: delete from own folder" on storage.objects
  for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- For the nightly cleanup only ----------
create or replace function public.expired_posts(max_rows int) returns table (id uuid, photo_paths text[])
language sql stable security definer set search_path = '' as $$
  select p.id, p.photo_paths from public.posts p where not public.post_is_fresh(p.created_at) order by p.created_at limit max_rows
$$;
-- photos left without a post: it was deleted, or publishing stopped halfway. One day of grace for slow uploads.
create or replace function public.orphan_photos(max_rows int) returns table (name text)
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'posts' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.posts p where o.name = any (p.photo_paths))
  limit max_rows
$$;

-- ---------- Who may call the functions ----------
revoke all on function
  public.post_retention_days(), public.photo_paths_ok(text[], uuid, uuid), public.can_see_user(uuid), public.post_is_fresh(timestamptz),
  public.can_see_post(uuid), public.is_my_post(uuid), public.can_see_photo(text), public.profile_stats(uuid),
  public.set_follow_status(), public.accept_waiting(), public.touch_training(), public.expired_posts(int), public.orphan_photos(int)
  from public, anon, authenticated;
grant execute on function
  public.post_retention_days(), public.photo_paths_ok(text[], uuid, uuid), public.can_see_user(uuid), public.post_is_fresh(timestamptz),
  public.can_see_post(uuid), public.is_my_post(uuid), public.can_see_photo(text), public.profile_stats(uuid)
  to authenticated;
grant execute on function public.expired_posts(int), public.orphan_photos(int) to service_role;

-- tell the API about the new tables at once
notify pgrst, 'reload schema';
