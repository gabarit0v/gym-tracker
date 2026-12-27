import { useEffect, useState } from 'react'
import { db } from '../db/db'
import { getCloud } from '../cloud/cloud'
import { cloudEnabled } from '../cloud/config'

const KEY = 'gym-welcome'

/**
 * Whether to show "Вход / Регистрация" before the app. Only on a phone where the app has never been used:
 * must be asked before the demo data is added. The answer is kept until the person signs in or skips.
 */
let decision: Promise<boolean> | undefined
export const decideWelcome = () => (decision ??= decide())

async function decide(): Promise<boolean> {
  const saved = localStorage.getItem(KEY)
  if (saved) return saved === 'show'
  const fresh = cloudEnabled && !getCloud().email && !(await db.kv.get('seeded'))
  localStorage.setItem(KEY, fresh ? 'show' : 'done')
  return fresh
}

/** null: not known yet (one short moment, once in a lifetime of the app on this phone) */
export function useWelcome() {
  const [show, setShow] = useState<boolean | null>(() => {
    const saved = localStorage.getItem(KEY)
    return saved ? saved === 'show' : null
  })
  useEffect(() => {
    // if even that fails, the app itself must still open
    decideWelcome().then(setShow, () => setShow(false))
  }, [])
  const done = () => {
    localStorage.setItem(KEY, 'done')
    setShow(false)
  }
  return { show, done }
}
