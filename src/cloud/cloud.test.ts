import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// a tiny server: one person, their role and request
const s = vi.hoisted(() => ({
  role: null as string | null,
  request: null as { status: string } | null,
  deleted: false,
  password: 'right-one' as string,
  down: false,
  calls: [] as string[],
  profile: null as Record<string, unknown> | null,
}))
vi.mock('./config', () => ({ cloudEnabled: true, SUPABASE_URL: 'http://test', SUPABASE_ANON_KEY: 'k' }))
vi.mock('./remote', () => ({ supabaseRemote: {} }))
vi.mock('./sync', () => ({ syncExercises: async () => (s.calls.push('sync'), { added: 0, linked: 0, pushed: 0 }) }))
vi.mock('./client', () => {
  const answer = (data: unknown) => (s.down ? { data: null, error: { message: 'Failed to fetch' } } : { data, error: null })
  let session: object | null = null
  const table = (name: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () => answer(name === 'profiles' ? s.profile : s.request),
      update: (row: Record<string, unknown>) => ({ eq: async () => (s.calls.push('update profile'), Object.assign(s.profile!, row), answer(null)) }),
    }
    return q
  }
  const client = {
    auth: {
      signInWithPassword: async (x: { email: string; password: string }) => {
        if (s.down) return { data: {}, error: { message: 'Failed to fetch' } }
        if (x.password !== s.password) return { data: {}, error: { message: 'Invalid login credentials', status: 400 } }
        session = { user: { id: 'me' } }
        return { data: { user: { id: 'me', email: x.email } }, error: null }
      },
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => (s.deleted ? { data: {}, error: { status: 403 } } : { data: { user: {} }, error: null }),
      signOut: async () => void (session = null),
    },
    rpc: async () => answer(s.role),
    from: table,
    storage: { from: () => ({ upload: async () => (s.calls.push('upload avatar'), { data: {}, error: null }) }) },
  }
  return { supabase: () => client }
})
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
vi.stubGlobal('window', new EventTarget())
const reply = vi.fn()
vi.stubGlobal('fetch', reply)

const { accessOf, checkAccess, currentUserId, getCloud, register, signIn, signOut } = await import('./cloud')
const { db } = await import('../db/db')
const now = () => accessOf(getCloud())
const answer = (status: number, body: object) => reply.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
const settle = () => new Promise((r) => setTimeout(r, 30))
const person = { email: ' New@mail.test ', password: 'right-one', username: 'newbie', name: '' }

beforeEach(async () => {
  Object.assign(s, { role: null, request: null, deleted: false, down: false, calls: [], profile: null })
  reply.mockReset()
  await signOut()
  await db.kv.clear()
})

describe('what the screens show', () => {
  it('out, waiting, closed, in', () => {
    expect(accessOf({ email: null, role: null })).toBe('out')
    expect(accessOf({ email: 'a', role: null, request: 'pending' })).toBe('waiting')
    expect(accessOf({ email: 'a', role: null })).toBe('closed')
    expect(accessOf({ email: 'a', role: null, request: 'approved' })).toBe('closed') // the access was taken away later
    expect(accessOf({ email: 'a', role: 'member' })).toBe('in')
  })
})

describe('registration', () => {
  it('ends with waiting, and nothing can be sent until the owner agrees', async () => {
    answer(200, { ok: true })
    s.request = { status: 'pending' }
    expect(await register(person)).toBe('waiting')
    expect(JSON.parse(reply.mock.calls[0][1].body)).toEqual({ email: 'New@mail.test', password: 'right-one', username: 'newbie', name: '' })
    expect(await currentUserId()).toBeNull()
    expect(JSON.stringify([...store])).not.toContain('right-one')
  })
  it('after the approval "Проверить" opens everything and sends the picture', async () => {
    answer(200, { ok: true })
    s.request = { status: 'pending' }
    await register({ ...person, avatar: { data: new ArrayBuffer(4), type: 'image/webp' } })
    expect(await checkAccess()).toBe('waiting')
    s.role = 'member'
    s.profile = { user_id: 'me', username: 'newbie', display_name: '', bio: '', is_private: false, avatar_path: null }
    expect(await checkAccess()).toBe('in')
    await settle()
    expect(await currentUserId()).toBe('me')
    expect(getCloud().profile?.avatar_path).toMatch(/^me\/.+\.webp$/)
    expect(s.calls).toEqual(expect.arrayContaining(['sync', 'upload avatar', 'update profile']))
    expect(await db.kv.get('pendingAvatar')).toBeUndefined()
  })
  it('a rejected person is signed out, the workouts stay', async () => {
    answer(200, { ok: true })
    s.request = { status: 'pending' }
    await register(person)
    await db.sessions.add({ status: 'done', startedAt: 1, notes: '', exercises: [] })
    Object.assign(s, { request: null, deleted: true })
    expect(await checkAccess()).toBe('rejected')
    expect(now()).toBe('out')
    expect(await db.sessions.count()).toBe(1)
  })
  it('shows what the server says: a taken nick, too many attempts, not set up', async () => {
    answer(409, { error: 'taken', message: 'Этот ник уже занят' })
    await expect(register(person)).rejects.toMatchObject({ kind: 'taken', message: 'Это имя пользователя уже занято, выберите другое' })
    answer(429, { error: 'limit', message: 'Слишком много попыток' })
    await expect(register(person)).rejects.toMatchObject({ message: 'Слишком много попыток. Повторите попытку через час' })
    for (const status of [404, 401]) {
      answer(status, { code: 'X', message: 'english text of the gateway' })
      await expect(register(person)).rejects.toMatchObject({ kind: 'setup' })
    }
    reply.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(register(person)).rejects.toMatchObject({ kind: 'offline' })
    expect(now()).toBe('out')
  })
  it('an email that was registered before gives a hint, not a statement', async () => {
    answer(200, { ok: true })
    await expect(register({ ...person, password: 'another-one' })).rejects.toThrow(/Если эта почта уже зарегистрирована/)
  })
})

describe('signing in', () => {
  it('a member gets in, a stranger with a login does not', async () => {
    s.role = 'member'
    expect(await signIn('a@b.co', 'right-one')).toBe('in')
    s.role = null
    expect(await checkAccess()).toBe('closed')
    expect(getCloud().profile).toBeUndefined()
  })
  it('without a network a member stays a member', async () => {
    s.role = 'member'
    await signIn('a@b.co', 'right-one')
    await settle()
    s.down = true
    await expect(checkAccess()).rejects.toMatchObject({ kind: 'offline' })
    expect(now()).toBe('in')
  })
  it('explains a wrong password and a missing network', async () => {
    await expect(signIn('a@b.co', 'nope')).rejects.toThrow('Неверная почта или пароль')
    s.down = true
    await expect(signIn('a@b.co', 'right-one')).rejects.toMatchObject({ kind: 'offline' })
    expect(now()).toBe('out')
  })
})
