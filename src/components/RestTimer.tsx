import { useEffect, useRef, useState } from 'react'
import { addTime, alarm, getTimer, stopTimer, subscribe, type TimerState } from '../lib/timer'
import { useSettings } from '../db/settings'
import { useLeave } from '../lib/motion'
import { go } from '../router'
import { CloseIcon } from './icons'
import { IconButton, Rolling } from './ui'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export function RestTimer() {
  const settings = useSettings()
  const [t, setT] = useState<TimerState | null>(getTimer)
  const [now, setNow] = useState(Date.now())
  useEffect(
    () =>
      subscribe((s) => {
        setNow(Date.now())
        setT(s)
      }),
    [],
  )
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
  return t ? <TimerCard t={t} now={now} /> : null
}

function TimerCard({ t, now }: { t: TimerState; now: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useLeave(ref, (n) => {
    n.classList.remove('float-in')
    return n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(24px) scale(0.96)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
  })
  const ms = Math.max(0, t.endAt - now)
  const left = Math.ceil(ms / 1000)
  return (
    <div ref={ref} className="float-in pointer-events-auto relative overflow-hidden rounded-3xl border border-line bg-card shadow-float">
      <div className="flex items-center gap-2 p-2 pl-4">
        <button className="min-h-12 flex-1 text-left" onClick={() => go('/workout')}>
          <span className="block text-xs font-medium text-muted">Отдых</span>
          <Rolling text={mmss(left)} className={`block text-3xl font-bold tracking-tight ${left <= 5 ? 'text-accent' : ''}`} />
        </button>
        <button className="h-12 rounded-2xl bg-card2 px-4 font-semibold" onClick={() => addTime(-15)}>−15</button>
        <button className="h-12 rounded-2xl bg-card2 px-4 font-semibold" onClick={() => addTime(15)}>+15</button>
        <IconButton label="Остановить таймер" className="h-12 w-12 bg-card2 text-muted" onClick={stopTimer}><CloseIcon size={20} /></IconButton>
      </div>
      <div className="h-1.5 bg-card2">
        <div className="t-linear h-full origin-left bg-accent" style={{ transform: `scaleX(${Math.min(1, ms / (t.total * 1000))})` }} />
      </div>
    </div>
  )
}
