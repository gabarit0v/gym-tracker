-- Calls the Edge Function "cleanup" every night. Run in SQL Editor after social.sql and after the function
-- is deployed. Safe to run again. Nothing to fill in.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- A random password known only to this database. The function asks the database whether the password is right,
-- so there is nothing to copy by hand, and the service_role key never gets into the database.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cleanup_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'cleanup_secret');
  end if;
end $$;

create or replace function public.cleanup_secret_ok(candidate text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.decrypted_secret = candidate from vault.decrypted_secrets s where s.name = 'cleanup_secret'), false)
$$;
revoke all on function public.cleanup_secret_ok(text) from public, anon, authenticated;
grant execute on function public.cleanup_secret_ok(text) to service_role;

-- every day at 03:17 UTC; a job with the same name is replaced
select cron.schedule('cleanup-posts', '17 3 * * *', $$
  select net.http_post(
    url := 'https://cecpxxbzzarmzdpetzym.supabase.co/functions/v1/cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cleanup-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cleanup_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
$$);

notify pgrst, 'reload schema';

-- To run it right now:
--   do $$ begin execute (select command from cron.job where jobname = 'cleanup-posts'); end $$;
-- What the last calls answered:
--   select created, status_code, content from net._http_response order by created desc limit 5;
