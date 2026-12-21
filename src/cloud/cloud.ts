import { useEffect, useState } from 'react'
import { cloudEnabled } from './config'
import { supabase } from './client'
import { supabaseRemote } from './remote'
import { syncExercises, type Role, type SyncResult } from './sync'

const KEY = 'gym-cloud'

export interface CloudState {
  email: string | null
  role: Role | null
  lastSyncAt?: number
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
  write({ email: data.user?.email ?? email, role })
}

export async function signOut() {
  await supabase().auth.signOut()
  write({ email: null, role: null })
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
