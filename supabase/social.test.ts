import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { openTestDb, sql } from './testdb'

let db: PGlite
const rows = async <T = Record<string, unknown>>(q: string, p?: unknown[]) => (await db.query<T>(q, p)).rows
const check = () => db.exec(sql('./social_check.sql')).then(() => 'did not finish', (e: Error) => e.message)

beforeAll(async () => {
  db = await openTestDb()
  // twice: the scripts promise that running them again is safe
  for (let i = 0; i < 2; i++) for (const f of ['./schema.sql', './social.sql', './cleanup_cron.sql']) await db.exec(sql(f).replace(/create extension.*$/gm, ''))
}, 60000)

describe('social.sql', () => {
  it('every access rule holds', async () => {
    expect(await check()).toContain('ВСЁ ХОРОШО')
  })
  it('the check leaves nothing behind', async () => {
    expect(await rows(`select 1 from auth.users union all select 1 from public.posts union all select 1 from storage.objects`)).toEqual([])
  })
  it('the check notices a broken rule', async () => {
    await db.exec(`create policy "oops" on public.posts for select to authenticated using (true)`)
    expect(await check()).toMatch(/ПРОБЛЕМА[\s\S]*закрытые посты не видны посторонним/)
    await db.exec(`drop policy "oops" on public.posts`)
    expect(await check()).toContain('ВСЁ ХОРОШО')
  })
  it('running the scripts again keeps the data', async () => {
    const id = '00000000-0000-4000-a000-000000000001'
    await db.exec(`insert into auth.users (id) values ('${id}'); insert into public.app_users values ('${id}', 'member'); insert into public.profiles (user_id, username) values ('${id}', 'keeper')`)
    await db.exec(sql('./schema.sql'))
    await db.exec(sql('./social.sql'))
    expect(await rows('select username from public.profiles')).toEqual([{ username: 'keeper' }])
    expect(await rows('select role from public.app_users')).toEqual([{ role: 'member' }])
    await db.exec(`delete from auth.users`)
  })
  it('opening a private profile accepts everybody who was waiting', async () => {
    const [a, b] = ['00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000002']
    await db.exec(`insert into auth.users (id) values ('${a}'), ('${b}');
      insert into public.profiles (user_id, username, is_private) values ('${a}', 'closed', true), ('${b}', 'fan', false);
      insert into public.follows (follower_id, followee_id) values ('${b}', '${a}')`)
    expect(await rows('select status from public.follows')).toEqual([{ status: 'pending' }])
    await db.exec(`update public.profiles set is_private = false where user_id = '${a}'`)
    expect(await rows('select status from public.follows')).toEqual([{ status: 'accepted' }])
    await db.exec(`delete from auth.users`)
    expect(await rows('select 1 from public.follows')).toEqual([])
  })
  it('the retention time is the same in SQL and in the app', async () => {
    const { POST_RETENTION_DAYS } = await import('../src/cloud/social')
    expect(await rows('select public.post_retention_days() as d')).toEqual([{ d: POST_RETENTION_DAYS }])
  })
})

describe('cleanup', () => {
  it('finds expired posts and photos without a post, leaves the rest', async () => {
    const [u, old, fresh] = ['00000000-0000-4000-a000-000000000001', '00000000-0000-4000-b000-000000000001', '00000000-0000-4000-b000-000000000002']
    await db.exec(`insert into auth.users (id) values ('${u}'); insert into public.profiles (user_id, username) values ('${u}', 'runner');
      insert into public.posts (id, user_id, started_at, title, summary, photo_paths, created_at) values
        ('${old}', '${u}', now(), 'old', '{"volume":1,"exercises":[]}', array['${u}/${old}/1.webp'], now() - interval '30 days 1 minute'),
        ('${fresh}', '${u}', now(), 'new', '{"volume":1,"exercises":[]}', array['${u}/${fresh}/1.webp'], now() - interval '29 days');
      insert into storage.objects (bucket_id, name, created_at) values
        ('posts', '${u}/${old}/1.webp', now() - interval '30 days'), ('posts', '${u}/${fresh}/1.webp', now() - interval '29 days'),
        ('posts', '${u}/lost/1.webp', now() - interval '2 days'), ('posts', '${u}/uploading/1.webp', now()), ('avatars', '${u}/a.webp', now() - interval '90 days')`)
    expect(await rows('select * from public.expired_posts(10)')).toEqual([{ id: old, photo_paths: [`${u}/${old}/1.webp`] }])
    expect(await rows('select * from public.orphan_photos(10)')).toEqual([{ name: `${u}/lost/1.webp` }])
  })
  it('the nightly call carries the password, and only that password is accepted', async () => {
    // the same line as in SETUP.md
    await db.exec(`do $$ begin execute (select command from cron.job where jobname = 'cleanup-posts'); end $$;`)
    const [call] = await rows<{ url: string; headers: Record<string, string> }>('select * from net.calls')
    expect(call.url).toMatch(/\/functions\/v1\/cleanup$/)
    const ok = async (s: string) => (await rows<{ ok: boolean }>('select public.cleanup_secret_ok($1) as ok', [s]))[0].ok
    expect(call.headers['x-cleanup-secret']).toHaveLength(64)
    expect([await ok(call.headers['x-cleanup-secret']), await ok(''), await ok('wrong')]).toEqual([true, false, false])
    expect(await rows('select 1 from vault.secrets')).toHaveLength(1)
  })
  it('people cannot call the password check', async () => {
    await expect(db.exec(`set role authenticated; select public.cleanup_secret_ok('x')`)).rejects.toThrow(/permission denied/)
    await db.exec('reset role')
  })
})
