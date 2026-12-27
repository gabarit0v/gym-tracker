import { useEffect, useRef } from 'react'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import type { Session, SessionExercise } from '../db/types'
import { useCloud } from '../cloud/cloud'
import { aiReady, askModel } from '../lib/ai'
import { parseTips, tipItems, tipsRequest, TIPS_SYSTEM } from '../lib/tips'
import { BoltIcon, SparkIcon } from './icons'

/** What to do today. Says who is speaking: the AI, or the app's own calculation from the last workout. */
export function AdviceNote({ hint, tip }: { hint?: string; tip?: string }) {
  const text = tip ?? hint
  if (!text) return null
  const Icon = tip ? SparkIcon : BoltIcon
  return (
    <div key={tip ? 'ai' : 'app'} className="rise mb-2 flex gap-2.5 rounded-2xl bg-accent/12 px-3 py-2.5 text-sm">
      <Icon size={18} className="mt-px shrink-0 text-accent" />
      <div className="min-w-0">
        <p className="text-xs font-bold text-accent">{tip ? 'Совет ИИ' : 'Расчёт прогрессии'}</p>
        <p className="mt-0.5">{text}</p>
      </div>
    </div>
  )
}

// survive leaving the screen: nothing is asked twice while the app is open
const asked = new Set<string>()
const ready = new Map<string, string>()

/**
 * Asks the AI once for all exercises that have no advice yet. Quiet: without a network, a key or a good answer
 * the calculated hint simply stays. `save` must ignore calls once the workout is being finished.
 */
export function useAiTips(session: Session, save: (f: (s: Session) => Session) => void) {
  const settings = useSettings()
  const { role } = useCloud()
  const on = settings.aiTips !== false && aiReady(settings.ai, role)
  const key = (e: SessionExercise) => `${session.id}:${e.uid}:${e.exerciseId}`
  const missing = on ? session.exercises.filter((e) => !e.tip) : []
  const now = useRef({ session, save })
  now.current = { session, save }
  const want = missing.map(key).join()

  useEffect(() => {
    if (!want) return
    let gone = false
    const put = () => {
      if (gone || !now.current.session.exercises.some((e) => !e.tip && ready.has(key(e)))) return
      now.current.save((s) => ({ ...s, exercises: s.exercises.map((e) => (!e.tip && ready.has(key(e)) ? { ...e, tip: ready.get(key(e)) } : e)) }))
    }
    put()
    // a short pause: several exercises added in a row become one request
    const t = setTimeout(async () => {
      const s = now.current.session
      const list = s.exercises.filter((e) => !e.tip && !asked.has(key(e)))
      if (!list.length || navigator.onLine === false) return
      list.forEach((e) => asked.add(key(e)))
      try {
        const [exercises, done] = await Promise.all([db.exercises.toArray(), db.sessions.where('status').equals('done').toArray()])
        const items = tipItems(s, list, new Map(exercises.map((e) => [e.id!, e])), done)
        if (!items.length) return
        const tips = parseTips(await askModel(settings.ai, TIPS_SYSTEM, [{ role: 'user', text: tipsRequest(items) }]), items)
        for (const e of list) if (tips.has(e.uid)) ready.set(key(e), tips.get(e.uid)!)
        put()
      } catch {
        // the calculated hint is already on the screen
      }
    }, 700)
    return () => {
      gone = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want])
}
