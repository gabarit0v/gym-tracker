import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { haptic, reducedMotion } from './motion'

/** One step of a damped spring. Returns new position and speed. */
export function springStep(x: number, v: number, target: number, stiffness: number, damping: number, dt: number): [number, number] {
  const nv = v + ((target - x) * stiffness - v * damping) * dt
  return [x + nv * dt, nv]
}

/** Which item is under the finger. `at` is a position in item widths, item centers are at whole numbers. */
export const nearest = (at: number, count: number) => Math.min(count - 1, Math.max(0, Math.round(at)))

/**
 * Liquid lens for a row of equal buttons (tab bar, segmented control).
 * Tap a button, or put a finger down and drag: the lens grows under the finger, follows it on a spring,
 * stretches with speed and snaps to the closest button on release.
 * Everything is written straight to `transform`, React does not re-render while dragging.
 *
 * The lens element must be exactly one button wide and stand at the first button.
 */
export function useLens({ count, index, grow, onSelect }: { count: number; index: number; /** how much the pressed lens swells, 1 = not at all */ grow: number; onSelect: (i: number) => void }): {
  lens: RefObject<HTMLDivElement | null>
  row: RefObject<HTMLDivElement | null>
  hover: number | null
  bind: Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', (e: PointerEvent) => void>
  /** true when a click only repeats what the finger has already done */
  handled: () => boolean
} {
  const lens = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const s = useRef({ x: Math.max(0, index), v: 0, target: Math.max(0, index), size: 1, sizeV: 0, down: false, hover: -1, raf: 0, time: 0, upAt: -1e9 }).current

  const draw = () => {
    const el = lens.current
    if (!el) return
    const stretch = Math.min(0.28, Math.abs(s.v) * 0.022)
    el.style.transform = `translateX(${s.x * 100}%) scale(${s.size * (1 + stretch)}, ${s.size * (1 - stretch * 0.55)})`
    // icons marked with data-lens swell as the lens passes over them, like under a magnifier
    row.current?.querySelectorAll<HTMLElement>('[data-lens]').forEach((item, i) => {
      const near = Math.max(0, 1 - Math.abs(s.x - i))
      item.style.transform = `scale(${1 + near * (s.size - 1) * 0.9})`
    })
  }
  const run = () => {
    if (s.raf) return
    s.time = performance.now()
    const tick = (now: number) => {
      // small fixed steps keep the spring stable even when frames are dropped
      let left = Math.min(0.064, (now - s.time) / 1000)
      s.time = now
      const size = s.down ? grow : 1
      while (left > 0) {
        const dt = Math.min(0.008, left)
        ;[s.x, s.v] = springStep(s.x, s.v, s.target, s.down ? 700 : 380, s.down ? 42 : 30, dt)
        ;[s.size, s.sizeV] = springStep(s.size, s.sizeV, size, 520, 26, dt)
        left -= dt
      }
      const rest = Math.abs(s.x - s.target) < 0.001 && Math.abs(s.v) < 0.01 && Math.abs(s.size - size) < 0.001 && Math.abs(s.sizeV) < 0.01
      if (rest) {
        s.x = s.target
        s.v = s.sizeV = 0
        s.size = size
      }
      draw()
      s.raf = rest ? 0 : requestAnimationFrame(tick)
    }
    s.raf = requestAnimationFrame(tick)
  }
  const moveTo = (target: number) => {
    s.target = target
    if (reducedMotion()) {
      s.x = target
      s.v = 0
      s.size = 1
      draw()
    } else run()
  }

  // the first frame must already be in place
  useLayoutEffect(draw)
  useEffect(() => {
    if (index >= 0 && !s.down) moveTo(index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, count])
  useEffect(
    () => () => {
      cancelAnimationFrame(s.raf)
      s.raf = 0
    },
    [s],
  )

  const at = (e: PointerEvent) => {
    const box = row.current!.getBoundingClientRect()
    return ((e.clientX - box.left) / box.width) * count - 0.5
  }
  const point = (i: number) => {
    if (i === s.hover) return
    if (s.hover >= 0) haptic(5) // tick when passing from one item to the next
    s.hover = i
    setHover(i)
  }
  const release = () => {
    s.down = false
    s.hover = -1
    setHover(null)
  }

  return {
    lens,
    row,
    hover,
    handled: () => performance.now() - s.upAt < 500,
    bind: {
      onPointerDown: (e) => {
        if (e.button !== 0 || !e.isPrimary) return
        row.current!.setPointerCapture(e.pointerId)
        s.down = true
        point(nearest(at(e), count))
        moveTo(nearest(at(e), count))
      },
      onPointerMove: (e) => {
        if (!s.down) return
        const x = at(e)
        point(nearest(x, count))
        // a little give at the edges instead of a hard stop
        const max = count - 1
        moveTo(x < 0 ? x * 0.15 : x > max ? max + (x - max) * 0.15 : x)
      },
      onPointerUp: (e) => {
        if (!s.down) return
        const i = nearest(at(e), count)
        release()
        s.upAt = performance.now()
        moveTo(i)
        if (i !== index) haptic()
        onSelect(i)
      },
      // the browser took the gesture over to scroll the page
      onPointerCancel: () => {
        if (!s.down) return
        release()
        moveTo(Math.max(0, index))
      },
    },
  }
}
