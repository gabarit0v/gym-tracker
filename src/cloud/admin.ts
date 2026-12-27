import { useSyncExternalStore } from 'react'
import { accessToken, getCloud } from './cloud'
import { cloudEnabled } from './config'
import { CloudError } from './errors'
import { callFunction } from './functions'
import { countRequests } from './social'
import type { Role } from './sync'

// For the owner only. The server checks that in every call; hiding the buttons is just for convenience.
export interface SignupRequest {
  user_id: string
  username: string
  display_name: string
  created_at: string
  email: string
}
export interface Member {
  user_id: string
  username: string | null
  role: Role
  email: string
}

async function admin<T>(body: object): Promise<T> {
  const token = await accessToken()
  if (!token) throw new CloudError('login', 'Требуется повторный вход')
  return callFunction<T>('admin', body, token)
}
export const listRequests = async () => (await admin<{ rows: SignupRequest[] }>({ action: 'list_requests' })).rows
export const listMembers = async () => (await admin<{ rows: Member[] }>({ action: 'list_members' })).rows
export const approve = (user_id: string) => admin<{ ok: true }>({ action: 'approve', user_id })
export const reject = (user_id: string) => admin<{ ok: true }>({ action: 'reject', user_id })
export const setRole = (user_id: string, role: 'admin' | 'member') => admin<{ ok: true }>({ action: 'set_role', user_id, role })

// ---------- how many people wait (the badge) ----------
let waiting = 0
const listeners = new Set<() => void>()
export function showWaiting(n: number) {
  waiting = n
  listeners.forEach((f) => f())
}
export const useWaiting = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => waiting)

/** Quiet: without a network, or before registration is set up on the server, the badge just stays as it is. */
export async function refreshWaiting() {
  if (!cloudEnabled || getCloud().role !== 'owner') return showWaiting(0)
  const n = await countRequests().catch(() => null)
  if (n !== null) showWaiting(getCloud().role === 'owner' ? n : 0)
}

export function watchRequests() {
  const seen = () => document.visibilityState === 'visible' && void refreshWaiting()
  const change = () => void refreshWaiting()
  let role = getCloud().role
  const onCloud = () => {
    if (getCloud().role === role) return
    role = getCloud().role
    change()
  }
  change()
  document.addEventListener('visibilitychange', seen)
  window.addEventListener('online', change)
  window.addEventListener('cloud-changed', onCloud)
  return () => {
    document.removeEventListener('visibilitychange', seen)
    window.removeEventListener('online', change)
    window.removeEventListener('cloud-changed', onCloud)
  }
}
