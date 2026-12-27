import { useEffect, useState } from 'react'
import { db } from '../db/db'
import type { Photo } from '../lib/photo'
import { cloudEnabled } from './config'
import { supabase } from './client'
import { CloudError, toCloudError } from './errors'
import { callFunction } from './functions'
import { supabaseRemote } from './remote'
import { forget, forgetAll } from './remoteData'
import { getMyAccess, getProfile, updateProfile, uploadAvatar, type Profile } from './social'
import { syncExercises, type Role, type SyncResult } from './sync'

const KEY = 'gym-cloud'

export interface CloudState {
  email: string | null
  role: Role | null
  /** no role yet: my request waits for the owner */
  request?: 'pending' | 'approved'
  lastSyncAt?: number
  userId?: string
  /** copy of my profile, so that the app knows me without a network */
  profile?: Profile
}

const read = (): CloudState => {
  try {
    return { email: null, role: null, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { email: null, role: null }
  }
}

function write(patch: Partial<CloudState>) {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch }))
  window.dispatchEvent(new Event('cloud-changed'))
}

export const getCloud = read

export function useCloud(): CloudState {
  const [state, setState] = useState(read)
  useEffect(() => {
    const on = () => setState(read())
    window.addEventListener('cloud-changed', on)
    return () => window.removeEventListener('cloud-changed', on)
  }, [])
  return state
}

/** out: no login, waiting: the owner has not answered yet, closed: a login without access, in: everything is open */
export type Access = 'out' | 'waiting' | 'closed' | 'in'
export const accessOf = (c: Pick<CloudState, 'email' | 'role' | 'request'>): Access => (!c.email ? 'out' : c.role ? 'in' : c.request === 'pending' ? 'waiting' : 'closed')

const loginProblem = (e: { message: string; status?: number; code?: string }) => {
  if (e.code === 'invalid_credentials' || e.message === 'Invalid login credentials') return new CloudError('refused', 'Неверная почта или пароль')
  if (e.status === 429) return new CloudError('refused', 'Слишком много попыток. Подождите несколько минут')
  return toCloudError(e)
}

export async function signIn(email: string, password: string): Promise<Access> {
  if (navigator.onLine === false) throw new CloudError('offline', 'Нет подключения к интернету')
  const { data, error } = await supabase().auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw loginProblem(error)
  try {
    const { role, request } = await getMyAccess(data.user.id)
    write({ email: data.user.email ?? email, role, userId: data.user.id, request: request ?? undefined, profile: undefined })
  } catch (e) {
    await supabase().auth.signOut()
    throw toCloudError(e)
  }
  if (read().role) void refreshProfile()
  return accessOf(read())
}

export interface NewAccount {
  email: string
  password: string
  username: string
  name: string
  avatar?: Photo | null
}
const AVATAR = 'pendingAvatar'

/** Asks for an account and signs in with it. The owner opens the access later. */
export async function register(a: NewAccount): Promise<Access> {
  const email = a.email.trim()
  await callFunction('register', { email, password: a.password, username: a.username.trim(), name: a.name.trim() })
  let access: Access
  try {
    access = await signIn(email, a.password)
  } catch (e) {
    const err = toCloudError(e)
    // the server does not say whether the email was registered before, so neither can we
    if (err.kind === 'refused') throw new CloudError('refused', 'Не удалось войти. Если эта почта уже зарегистрирована, войдите с прежним паролем')
    throw new CloudError(err.kind, `Заявка отправлена, но войти не удалось: ${err.message}. Откройте «Вход»`)
  }
  // without a role the server takes no files yet: the picture waits on the phone
  if (a.avatar) await db.kv.put({ key: AVATAR, value: { userId: read().userId, photo: a.avatar } })
  return access
}

/** Asks the server again. Returns 'rejected' when the login no longer exists. */
export async function checkAccess(): Promise<Access | 'rejected'> {
  const before = read()
  if (!before.email) return 'out'
  const id = await signedInId()
  if (!id) throw new CloudError('login', 'Требуется повторный вход')
  const { role, request, deleted } = await getMyAccess(id)
  // signed out or changed the account meanwhile
  if (read().email !== before.email) return accessOf(read())
  if (deleted) {
    await signOut()
    return 'rejected'
  }
  write({ role, request: request ?? undefined, ...(role ? {} : { profile: undefined }) })
  if (role && !before.role) {
    void refreshProfile()
    syncQuietly()
  }
  return accessOf(read())
}

/** The picture chosen while registering goes up once the profile exists */
async function sendPendingAvatar(profile: Profile) {
  const row = await db.kv.get(AVATAR)
  const v = row?.value as { userId?: string; photo: Photo } | undefined
  if (!v || v.userId !== profile.user_id) return
  if (!profile.avatar_path) {
    const { user_id, ...rest } = profile
    const avatar_path = await uploadAvatar(user_id, v.photo)
    await updateProfile(user_id, { ...rest, avatar_path })
    if (read().userId === user_id) rememberProfile({ ...profile, avatar_path })
    forget(`me:${user_id}`)
  }
  await db.kv.delete(AVATAR)
}

export async function signOut() {
  await supabase().auth.signOut()
  localStorage.removeItem(KEY)
  forgetAll()
  write({ email: null, role: null })
}

export const rememberProfile = (profile: Profile | null) => write({ profile: profile ?? undefined })

/** Keeps the copy of my role and profile up to date, also after a change on another phone. Quiet. */
export async function refreshProfile() {
  try {
    if (!cloudEnabled || !read().email) return
    const access = await checkAccess()
    const id = access === 'in' ? await currentUserId() : null
    if (!id) return
    const p = await getProfile(id)
    // signed out or changed the account meanwhile
    if (read().userId !== id) return
    rememberProfile(p)
    if (p) await sendPendingAvatar(p)
  } catch {
    // no network, or the feed is not set up on the server: the old copy stays
  }
}

/** Id of the login, with or without access. Works offline; logins made before the feed existed are filled in here. */
async function signedInId(): Promise<string | null> {
  const st = read()
  if (!st.email) return null
  if (st.userId) return st.userId
  const { data } = await supabase().auth.getSession()
  if (data.session) write({ userId: data.session.user.id })
  return data.session?.user.id ?? null
}
/** Id of the signed in person. Null while the owner has not opened the access: then nothing is sent anywhere. */
export const currentUserId = async () => (accessOf(read()) === 'in' ? signedInId() : null)

export async function accessToken(): Promise<string | null> {
  const { data } = await supabase().auth.getSession()
  return data.session?.access_token ?? null
}

export async function runSync(): Promise<SyncResult> {
  const st = read()
  if (!cloudEnabled || accessOf(st) !== 'in') throw new Error('Вход в облако не выполнен')
  const result = await syncExercises(supabaseRemote, st.role)
  write({ lastSyncAt: Date.now() })
  return result
}

/** Fire-and-forget sync for places where the user should not wait or see errors (offline is normal). */
export function syncQuietly() {
  if (!cloudEnabled || accessOf(read()) !== 'in') return
  runSync().catch(() => undefined)
}
