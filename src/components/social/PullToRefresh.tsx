import { useEffect, useRef, useState, type ReactNode } from 'react'
import { haptic } from '../../lib/motion'

const READY = 64 // px the page has to be pulled

/** Pull the page down at its very top to load it again. Moves only `transform`. */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<void>; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const run = useRef(onRefresh)
  run.current = onRefresh

  // plain DOM listeners: React's touchmove cannot call preventDefault
  useEffect(() => {
    const el = box.current!
    let from = 0, side = 0, dy = 0, loading = false
    let state: 'no' | 'maybe' | 'pull' = 'no'
    const place = (y: number, smooth: boolean) => {
      el.style.transition = ring.current!.style.transition = smooth ? '' : 'none'
      // no transform at rest: it would change how fixed children are placed
      el.style.transform = y ? `translateY(${y}px)` : ''
      ring.current!.style.transform = `translateY(${y - 44}px) rotate(${y * 4}deg)`
      ring.current!.style.opacity = String(Math.min(1, y / READY))
    }
    const start = (e: TouchEvent) => {
      state = !loading && e.touches.length === 1 && window.scrollY <= 0 ? 'maybe' : 'no'
      from = e.touches[0].clientY
      side = e.touches[0].clientX
      dy = 0
    }
    const move = (e: TouchEvent) => {
      if (state === 'no') return
      const y = e.touches[0].clientY - from
      if (state === 'maybe') {
        if (y < -4 || Math.abs(e.touches[0].clientX - side) > Math.abs(y) + 4) state = 'no'
        else if (y > 8) state = 'pull'
        if (state !== 'pull') return
      }
      if (e.cancelable) e.preventDefault()
      const next = Math.min(110, Math.max(0, y - 8) * 0.45)
      if (dy < READY && next >= READY) haptic()
      dy = next
      place(dy, false)
    }
    const end = async () => {
      if (state !== 'pull') return
      state = 'no'
      if (dy < READY) return place(0, true)
      loading = true
      setBusy(true)
      place(READY, true)
      await run.current()
      loading = false
      setBusy(false)
      place(0, true)
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [])

  return (
    <div className="relative min-h-[70vh]">
      <div ref={ring} role="status" aria-label={busy ? 'Обновление' : undefined} className="t-spring pointer-events-none absolute top-0 left-1/2 z-10 -ml-4 h-8 w-8 opacity-0" style={{ transform: 'translateY(-44px)' }}>
        <div className={`h-full w-full rounded-full border-3 border-line border-t-accent ${busy ? 'spin' : ''}`} />
      </div>
      <div ref={box} className="t-spring">{children}</div>
    </div>
  )
}
