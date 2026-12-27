import { useEffect, useState } from 'react'
import { cloudEnabled } from './config'
import { supabase } from './client'
import { supabaseRemote } from './remote'
import { forgetAll } from './remoteData'
import { getProfile, type Profile } from './social'
import { syncExercises, type Role, type SyncResult } from './sync'

const KEY = 'gym-cloud'

export interface CloudState {
  email: string | null
  role: Role | null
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

async function fetchRole(): Promise<Role | null> {
  const { data, error } = await supabase().from('app_users').select('role').maybeSingle()
  if (error) throw new Error(error.message)
  return (data?.role as Role | undefined) ?? null
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase().auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Неверная почта или пароль' : error.message)
  const role = await fetchRole()
  if (!role) {
    await supabase().auth.signOut()
    throw new Error('Для этого аккаунта не выдана роль. Напиши владельцу.')
  }
  write({ email: data.user?.email ?? email, role, userId: data.user?.id })
  void refreshProfile()
}

export async function signOut() {
  await supabase().auth.signOut()
  localStorage.removeItem(KEY)
  forgetAll()
  write({ email: null, role: null })
}

export const rememberProfile = (profile: Profile | null) => write({ profile: profile ?? undefined })

/** Keeps the copy of my profile up to date, also after it was changed on another phone. Quiet. */
export async function refreshProfile() {
  try {
    const id = cloudEnabled ? await currentUserId() : null
    if (!id) return
    const p = await getProfile(id)
    // signed out or changed the account meanwhile
    if (read().userId === id) rememberProfile(p)
  } catch {
    // no network, or the feed is not set up on the server: the old copy stays
  }
}

/** Id of the signed in person. Works offline; logins made before the feed existed are filled in here. */
export async function currentUserId(): Promise<string | null> {
  const st = read()
  if (!st.email) return null
  if (st.userId) return st.userId
  const { data } = await supabase().auth.getSession()
  if (data.session) write({ userId: data.session.user.id })
  return data.session?.user.id ?? null
}

export async function accessToken(): Promise<string | null> {
  const { data } = await supabase().auth.getSession()
  return data.session?.access_token ?? null
}

export async function runSync(): Promise<SyncResult> {
  const st = read()
  if (!cloudEnabled || !st.email) throw new Error('Вход в облако не выполнен')
  const result = await syncExercises(supabaseRemote, st.role)
  write({ lastSyncAt: Date.now() })
  return result
}

/** Fire-and-forget sync for places where the user should not wait or see errors (offline is normal). */
export function syncQuietly() {
  if (!cloudEnabled || !read().email) return
  runSync().catch(() => undefined)
}
