import { useEffect, useState } from 'react'
import { addTime, alarm, getTimer, stopTimer, subscribe, type TimerState } from '../lib/timer'
import { useSettings } from '../db/settings'
import { go } from '../router'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export function RestTimer() {
  const settings = useSettings()
  const [t, setT] = useState<TimerState | null>(getTimer)
  const [now, setNow] = useState(Date.now())
  useEffect(() => subscribe(setT), [])
  useEffect(() => {
    if (!t) return
    const id = setInterval(() => {
      const n = Date.now()
      setNow(n)
      if (n >= t.endAt) {
        // fire only if the timer ended recently (not when reopening the app an hour later)
        if (n - t.endAt < 5000) alarm(settings.timerSound)
        stopTimer()
      }
    }, 250)
    return () => clearInterval(id)
  }, [t, settings.timerSound])
  if (!t) return null
  const left = Math.max(0, Math.ceil((t.endAt - now) / 1000))
  const pct = Math.min(100, ((t.total - left) / t.total) * 100)
  return (
    <div className="bottom-safe fixed inset-x-0 z-40 mx-auto max-w-xl px-3">
      <div className="overflow-hidden rounded-2xl bg-card2 shadow-2xl ring-1 ring-line">
        <div className="h-1 bg-accent transition-all" style={{ width: `${pct}%` }} />
        <div className="flex items-center gap-2 p-2">
          <span className="w-20 text-center font-mono text-2xl font-bold tabular-nums">{mmss(left)}</span>
          <button className="h-11 flex-1 text-left text-sm text-muted" onClick={() => go('/workout')}>Отдых</button>
          <button className="h-11 rounded-lg bg-card px-3" onClick={() => addTime(-15)}>−15</button>
          <button className="h-11 rounded-lg bg-card px-3" onClick={() => addTime(15)}>+15</button>
          <button className="h-11 rounded-lg bg-card px-3" onClick={stopTimer}>Стоп</button>
        </div>
      </div>
    </div>
  )
}
