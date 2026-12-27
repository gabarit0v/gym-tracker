import type { CryptoInfo } from '../lib/vault'
import { supabase } from './client'
import { call } from './social'

export interface CopyInfo {
  id: string
  /** the day on the phone, 2026-12-27. One copy per day */
  day: string
  updated_at: string
  version: number
  workouts: number
  size: number
  crypto: CryptoInfo | null
}
export type NewCopy = Pick<CopyInfo, 'day' | 'version' | 'workouts' | 'crypto'> & { user_id: string; payload: string }
/** the same limit as in supabase/backups.sql */
export const MAX_SIZE = 5 * 1024 * 1024

const table = () => supabase().from('backups')
/** Newest first, without the contents */
export const listCopies = (me: string) => call<CopyInfo[]>(() => table().select('id,day,updated_at,version,workouts,size,crypto').eq('user_id', me).order('updated_at', { ascending: false }))
export const loadCopy = async (id: string) => (await call<{ payload: string } | null>(() => table().select('payload').eq('id', id).maybeSingle(), 60000))?.payload ?? null
/** Replaces the copy of the same day; the server keeps the last 3 */
export const putCopy = (c: NewCopy) => call<null>(() => table().upsert(c, { onConflict: 'user_id,day' }), 60000)
export const deleteCopies = (me: string, onlyOpen = false) => call<null>(() => (onlyOpen ? table().delete().eq('user_id', me).is('crypto', null) : table().delete().eq('user_id', me)))
