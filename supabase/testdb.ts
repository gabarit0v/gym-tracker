// A local Postgres (PGlite, only for tests) that looks like a Supabase project:
// the same roles, auth.uid(), storage tables, and empty stand-ins for cron, net and vault.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

export const sql = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')

export async function openTestDb() {
  const db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    create schema auth; create schema storage; create schema cron; create schema net; create schema vault;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
    create function auth.uid() returns uuid language sql stable as $$
      select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, created_at timestamptz default now(), unique (bucket_id, name));
    alter table storage.objects enable row level security;
    grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1 : cardinality(string_to_array(name, '/')) - 1] $$;
    create table vault.secrets (id uuid default gen_random_uuid(), name text, secret text);
    create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
    create function vault.create_secret(secret text, name text) returns uuid language sql as $$ insert into vault.secrets (name, secret) values (name, secret) returning id $$;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns int language sql as $$
      insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = s, command = c returning 1 $$;
    create table net.calls (url text, headers jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns int language sql as $$ insert into net.calls values (url, headers) returning 1 $$;
  `)
  return db
}
