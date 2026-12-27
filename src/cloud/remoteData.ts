import { useCallback, useEffect, useRef, useState } from 'react'
import { CloudError, toCloudError } from './errors'
import { forgetLinks } from './social'

// What was loaded last, so that going back shows a screen at once and then quietly refreshes it.
// Lives in memory only: other people's posts are not stored on the phone.
const cache = new Map<string, unknown>()

export const peek = <T>(key: string) => cache.get(key) as T | undefined
export const keep = (key: string, value: unknown) => void cache.set(key, value)
export const forget = (prefix = '') => {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k)
}
/** After signing out nothing of the previous person may stay on the screen */
export const forgetAll = () => {
  forget()
  forgetLinks()
}

export interface Remote<T> {
  data: T | undefined
  error: CloudError | null
  reload: () => Promise<void>
  /** change what is shown right away, before the server answers */
  set: (v: T) => void
}

/** Loads data for a screen. `key` null means "not yet". */
export function useRemote<T>(key: string | null, load: () => Promise<T>): Remote<T> {
  const [, redraw] = useState(0)
  const [error, setError] = useState<CloudError | null>(null)
  const fn = useRef(load)
  fn.current = load
  const now = useRef(key)
  now.current = key

  const reload = useCallback(async () => {
    if (!key) return
    try {
      keep(key, await fn.current())
      if (now.current === key) setError(null)
    } catch (e) {
      if (now.current === key) setError(toCloudError(e))
    }
    redraw((n) => n + 1)
  }, [key])
  useEffect(() => {
    setError(null)
    void reload()
  }, [reload])
  const set = useCallback((v: T) => {
    if (!key) return
    keep(key, v)
    redraw((n) => n + 1)
  }, [key])
  return { data: key ? peek<T>(key) : undefined, error, reload, set }
}

/**
 * Puts a freshly loaded first page on top of a longer list that is already on the screen:
 * new posts appear, changed ones are updated, deleted ones disappear, older pages stay.
 */
export function mergeFirstPage<T extends { id: string; created_at: string }>(shown: T[], fresh: T[], pageSize: number): T[] {
  if (fresh.length < pageSize) return fresh // this is everything there is
  const last = fresh[fresh.length - 1].created_at
  const ids = new Set(fresh.map((x) => x.id))
  return [...fresh, ...shown.filter((x) => !ids.has(x.id) && x.created_at < last)]
}
