import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { DEFAULT_SETTINGS, type Settings } from './types'

// last value read, so a screen opens with real values at once and switches do not slide on their own
let last = DEFAULT_SETTINGS

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings')
  const saved = (row?.value ?? {}) as Partial<Settings>
  last = { ...DEFAULT_SETTINGS, ...saved, ai: { ...DEFAULT_SETTINGS.ai, ...(saved.ai ?? {}) } }
  return last
}

export async function updateSettings(patch: Partial<Settings>) {
  const cur = await getSettings()
  await db.kv.put({ key: 'settings', value: { ...cur, ...patch } })
}

export function useSettings(): Settings {
  return useLiveQuery(getSettings, [], last)
}
