import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { openTestDb, sql } from './testdb'
import { loadFunction, passwords } from './testfn'

let db: PGlite
const rows = async <T = Record<string, unknown>>(q: string) => (await db.query<T>(q)).rows
const OWNER = '00000000-0000-4000-a000-000000000001'
const MEMBER = '00000000-0000-4000-a000-000000000002'
type Env = Record<string, string>
const call = async (name: string, body: unknown, headers: Record<string, string> = {}, env?: Env) => {
  const res = await loadFunction(db, name, env)(new Request('http://test', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers }))
  return { status: res.status, ...((await res.json()) as { ok?: boolean; error?: string; message?: string; rows?: { user_id: string; username: string; email: string; role?: string }[] }) }
}
const good = { email: 'New@Mail.test', password: 'long-enough', username: 'Newbie', name: 'Новый' }
const register = (patch: object = {}, ip = '1.1.1.1', env?: Env) => call('register', { ...good, ...patch }, { 'cf-connecting-ip': ip }, env)
const admin = (who: string, body: object) => call('admin', body, { Authorization: `Bearer ${who}` })
const idOf = async (email: string) => (await rows<{ id: string }>(`select id from auth.users where email = '${email}'`))[0]?.id

beforeAll(async () => {
  db = await openTestDb()
  for (const f of ['./schema.sql', './social.sql', './registration.sql', './backups.sql']) await db.exec(sql(f))
}, 60000)
beforeEach(async () => {
  passwords.clear()
  await db.exec(`delete from auth.users; delete from public.signup_attempts;
    insert into auth.users (id, email) values ('${OWNER}', 'owner@mail.test'), ('${MEMBER}', 'member@mail.test');
    insert into public.app_users values ('${OWNER}', 'owner'), ('${MEMBER}', 'member');
    insert into public.profiles (user_id, username) values ('${MEMBER}', 'Friend')`)
})
afterEach(() => vi.unstubAllGlobals())

describe('register', () => {
  it('creates a login without a role and a waiting request', async () => {
    expect(await register()).toMatchObject({ status: 200, ok: true })
    const id = await idOf('new@mail.test')
    expect(await rows(`select username, display_name, status from public.signup_requests where user_id = '${id}'`)).toEqual([{ username: 'Newbie', display_name: 'Новый', status: 'pending' }])
    expect(await rows(`select 1 from public.app_users where user_id = '${id}'`)).toEqual([])
  })
  it.each([[{ email: 'nope' }], [{ password: '1234567' }], [{ password: 'я'.repeat(40) }], [{ username: 'ab' }], [{ username: 'две слова' }], [{ name: 'x'.repeat(41) }], [{ email: 5 }], [{ name: 'x'.repeat(3000) }]])('refuses %j', async (patch) => {
    expect(await register(patch)).toMatchObject({ status: 400, error: 'invalid' })
    expect(await rows('select 1 from public.signup_attempts')).toEqual([])
  })
  it('refuses rubbish instead of a request', async () => {
    for (const x of ['', 'null', '[1', '"x"']) expect(await call('register', x)).toMatchObject({ status: 400 })
  })
  it('a nick is unique whatever the case, among members and among those who wait', async () => {
    expect(await register({ username: 'fRIEND' })).toMatchObject({ status: 409, error: 'taken' })
    await register()
    expect(await register({ username: 'NEWBIE', email: 'b@mail.test' })).toMatchObject({ error: 'taken' })
  })
  it('does not tell that the email is registered, and changes nothing', async () => {
    const taken = await register({ email: 'member@mail.test' })
    expect(taken).toEqual(await register({ username: 'another' }))
    expect(passwords.has('member@mail.test')).toBe(false)
    expect(await rows(`select 1 from public.signup_requests where user_id = '${MEMBER}'`)).toEqual([])
  })
  it('stops after 5 attempts with one email, 10 from one address, and forgets after an hour', async () => {
    for (let i = 0; i < 5; i++) await register({ username: 'friend' }, `2.2.2.${i}`)
    expect(await register({}, '2.2.2.9')).toMatchObject({ status: 429, error: 'limit' })
    for (let i = 0; i < 10; i++) await register({ username: 'friend', email: `a${i}@mail.test` }, '3.3.3.3')
    expect(await register({ email: 'z@mail.test' }, '3.3.3.3')).toMatchObject({ error: 'limit' })
    await db.exec(`update public.signup_attempts set created_at = now() - interval '61 minutes'`)
    expect(await register({}, '3.3.3.3')).toMatchObject({ ok: true })
  })
  it('an invented x-forwarded-for does not help to get around the limit', async () => {
    for (let i = 0; i < 10; i++) await call('register', { ...good, username: 'friend', email: `b${i}@mail.test` }, { 'x-forwarded-for': `9.9.9.${i}, 4.4.4.4` })
    expect(await call('register', { ...good, email: 'c@mail.test' }, { 'x-forwarded-for': '8.8.8.8, 4.4.4.4' })).toMatchObject({ error: 'limit' })
  })
  it('stores neither the address nor the email in the counters', async () => {
    await register()
    expect(JSON.stringify(await rows('select * from public.signup_attempts'))).not.toMatch(/1\.1\.1\.1|new@mail/i)
  })
  it('accepts no more than 30 waiting people', async () => {
    await db.exec(`insert into auth.users (email) select 'w' || i || '@mail.test' from generate_series(1, 30) i;
      insert into public.signup_requests (user_id, username) select id, 'w_' || split_part(email, '@', 1) from auth.users where email like 'w%'`)
    expect(await register()).toMatchObject({ status: 429, error: 'full' })
  })
  it('writes to the owner only when the secrets are set, and survives a broken mail service', async () => {
    const sent = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'))
    vi.stubGlobal('fetch', sent)
    await register()
    expect(sent).not.toHaveBeenCalled()
    const env = { RESEND_API_KEY: 'k', OWNER_EMAIL: 'owner@mail.test' }
    await register({ email: 'd@mail.test', username: 'dada' }, '1.1.1.1', env)
    expect(JSON.parse(String(sent.mock.calls[0][1].body))).toMatchObject({ to: ['owner@mail.test'], text: expect.stringContaining('@dada') })
    sent.mockRejectedValue(new Error('down'))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await register({ email: 'e@mail.test', username: 'eve' }, '1.1.1.1', env)).toMatchObject({ ok: true })
  })
})

describe('admin', () => {
  it('is only for the owner', async () => {
    await register()
    const id = (await idOf('new@mail.test'))!
    for (const who of [MEMBER, id]) for (const action of ['list_requests', 'approve', 'reject', 'list_members', 'set_role'])
      expect(await admin(who, { action, user_id: id, role: 'admin' })).toMatchObject({ status: 403 })
    expect(await admin('nobody', { action: 'list_requests' })).toMatchObject({ status: 401 })
    expect(await idOf('new@mail.test')).toBe(id)
  })
  it('approves once: role and profile appear, the request leaves the list', async () => {
    await register()
    const { rows: list } = await admin(OWNER, { action: 'list_requests' })
    expect(list).toMatchObject([{ username: 'Newbie', email: 'new@mail.test' }])
    const user_id = list![0].user_id
    expect(await admin(OWNER, { action: 'approve', user_id })).toMatchObject({ ok: true })
    expect(await admin(OWNER, { action: 'approve', user_id })).toMatchObject({ error: 'gone' })
    expect(await rows(`select a.role, p.username, p.display_name from public.app_users a join public.profiles p using (user_id) where user_id = '${user_id}'`)).toEqual([{ role: 'member', username: 'Newbie', display_name: 'Новый' }])
    expect((await admin(OWNER, { action: 'list_requests' })).rows).toEqual([])
  })
  it('approves even when somebody took the nick meanwhile', async () => {
    await register()
    await db.exec(`update public.profiles set username = 'newbie' where user_id = '${MEMBER}'`)
    const user_id = await idOf('new@mail.test')
    expect(await admin(OWNER, { action: 'approve', user_id })).toMatchObject({ ok: true })
    expect(await rows(`select role from public.app_users where user_id = '${user_id}'`)).toEqual([{ role: 'member' }])
    expect(await rows(`select 1 from public.profiles where user_id = '${user_id}'`)).toEqual([])
  })
  it('rejecting deletes the login, but never a member', async () => {
    await register()
    expect(await admin(OWNER, { action: 'reject', user_id: await idOf('new@mail.test') })).toMatchObject({ ok: true })
    expect(await idOf('new@mail.test')).toBeUndefined()
    expect(await rows('select 1 from public.signup_requests')).toEqual([])
    for (const user_id of [MEMBER, OWNER]) expect(await admin(OWNER, { action: 'reject', user_id })).toMatchObject({ error: 'gone' })
    expect(await idOf('member@mail.test')).toBe(MEMBER)
  })
  it('changes roles between admin and member only', async () => {
    expect(await admin(OWNER, { action: 'set_role', user_id: MEMBER, role: 'admin' })).toMatchObject({ ok: true })
    expect(await admin(OWNER, { action: 'set_role', user_id: MEMBER, role: 'owner' })).toMatchObject({ status: 400 })
    expect(await admin(OWNER, { action: 'set_role', user_id: OWNER, role: 'member' })).toMatchObject({ status: 400 })
    expect((await admin(OWNER, { action: 'list_members' })).rows!.map((r) => r.role)).toEqual(['owner', 'admin'])
  })
  it('refuses unknown actions and ids', async () => {
    for (const b of [{}, { action: 'drop' }, { action: 'approve', user_id: "x' or 1=1" }, { action: 'drop', user_id: MEMBER }]) expect(await admin(OWNER, b)).toMatchObject({ status: 400 })
  })
})
