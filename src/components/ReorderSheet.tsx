import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { haptic, reducedMotion } from '../lib/motion'
import { placeInSet, reorder, type Grouped } from '../lib/supersets'
import { GripIcon, MinusIcon } from './icons'
import { SetBar, SetPill } from './superset'
import { Button, Sheet } from './ui'

const ROW = 64
const EDGE = 80 // closer than this to the edge of the sheet the list scrolls by itself

/** All exercises as short rows: drag by the handle, remove with the minus. Every change is applied at once. */
export function ReorderSheet<T extends Grouped>({ list, label, sub, onChange, onRemove, onClose }: {
  list: T[]
  label: (e: T) => string
  sub?: (e: T) => string
  onChange: (list: T[]) => void
  onRemove: (uid: string) => void
  onClose: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; drop?: boolean } | null>(null)
  const hold = useRef({ y: 0, last: 0, scroll: 0, raf: 0, timer: 0 })
  const gap = useRef<number | null>(null)

  useEffect(() => {
    const h = hold.current
    return () => {
      cancelAnimationFrame(h.raf)
      clearTimeout(h.timer)
    }
  }, [])
  // the rows under a removed one slide up
  useLayoutEffect(() => {
    if (gap.current === null) return
    const rows = [...box.current!.children].slice(gap.current)
    gap.current = null
    if (!reducedMotion()) rows.forEach((r) => r.animate?.([{ transform: `translateY(${ROW}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' }))
  }, [list.length])

  const panel = () => box.current?.closest<HTMLElement>('[data-scroll]')
  const follow = () => {
    const h = hold.current
    const dy = h.last - h.y + (panel()?.scrollTop ?? 0) - h.scroll
    setDrag((d) => {
      if (!d || d.drop) return d
      const to = Math.max(0, Math.min(list.length - 1, d.from + Math.round(dy / ROW)))
      return { ...d, dy: Math.max(-d.from * ROW - 12, Math.min((list.length - 1 - d.from) * ROW + 12, dy)), to }
    })
  }
  const target = drag?.to
  useEffect(() => {
    if (target !== undefined) haptic(6)
  }, [target])

  const down = (e: PointerEvent<HTMLButtonElement>, i: number) => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const h = hold.current
    h.y = h.last = e.clientY
    h.scroll = panel()?.scrollTop ?? 0
    setDrag({ from: i, to: i, dy: 0 })
    const tick = () => {
      const p = panel()
      if (p) {
        const r = p.getBoundingClientRect()
        const step = h.last < r.top + EDGE + 40 ? -7 : h.last > r.bottom - EDGE - 40 ? 7 : 0
        const was = p.scrollTop
        if (step && h.last !== h.y) p.scrollTop += step
        if (p.scrollTop !== was) follow()
      }
      h.raf = requestAnimationFrame(tick)
    }
    h.raf = requestAnimationFrame(tick)
  }
  const move = (e: PointerEvent) => {
    if (!drag || drag.drop) return
    hold.current.last = e.clientY
    follow()
  }
  const up = (cancelled: boolean) => {
    if (!drag || drag.drop) return
    const h = hold.current
    cancelAnimationFrame(h.raf)
    const { from } = drag
    const to = cancelled ? from : drag.to
    // glide into the slot first, only then change the order
    setDrag({ from, to, dy: (to - from) * ROW, drop: true })
    h.timer = window.setTimeout(() => {
      setDrag(null)
      if (to !== from) onChange(reorder(list, from, to))
    }, reducedMotion() ? 0 : 200)
  }

  // colors show at once what the superset will look like after the drop
  const after = drag ? reorder(list, drag.from, drag.to) : list
  const some = list.some((e) => e.superset)

  return (
    <Sheet open onClose={onClose} title="Изменить порядок">
      <p className="text-sm text-muted">
        Перетащите упражнение за значок справа.{some && ' Внутри суперсета упражнение присоединится к нему, снаружи — выйдет из него.'}
      </p>
      <div ref={box} className="relative select-none">
        {list.map((e, i) => {
          const mine = drag?.from === i
          const shift = !drag || mine ? 0 : i > drag.from && i <= drag.to ? -ROW : i < drag.from && i >= drag.to ? ROW : 0
          const place = placeInSet(after, after.findIndex((x) => x.uid === e.uid))
          return (
            <div
              key={e.uid}
              data-row={e.uid}
              className={`relative flex items-center gap-2 rounded-2xl pl-3 ${mine ? 'z-10 bg-card2 shadow-float' : ''} ${drag && (!mine || drag.drop) ? 't-spring' : ''}`}
              style={{ height: ROW, transform: mine ? `translateY(${drag.dy}px)${drag.drop ? '' : ' scale(1.02)'}` : shift ? `translateY(${shift}px)` : undefined }}
            >
              {!mine && <SetBar place={place} />}
              <button
                aria-label={`Удалить: ${label(e)}`}
                className="flex h-12 w-11 shrink-0 items-center justify-center"
                onClick={() => {
                  gap.current = i
                  onRemove(e.uid)
                }}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-danger-fill text-on-danger"><MinusIcon size={18} strokeWidth={3} /></span>
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{label(e)}</p>
                {sub && <p className="truncate text-sm text-muted">{sub(e)}</p>}
              </div>
              <SetPill place={place} />
              <button
                data-drag
                aria-label={`Переместить: ${label(e)}. Стрелки вверх и вниз`}
                className="no-press flex h-14 w-13 shrink-0 cursor-grab touch-none items-center justify-center text-muted"
                onPointerDown={(ev) => down(ev, i)}
                onPointerMove={move}
                onPointerUp={() => up(false)}
                onPointerCancel={() => up(true)}
                onContextMenu={(ev) => ev.preventDefault()}
                onKeyDown={(ev) => {
                  const to = ev.key === 'ArrowUp' ? i - 1 : ev.key === 'ArrowDown' ? i + 1 : -1
                  if (to < 0 || to >= list.length) return
                  ev.preventDefault()
                  onChange(reorder(list, i, to))
                }}
              >
                <GripIcon />
              </button>
            </div>
          )
        })}
        {!list.length && <p className="py-6 text-center text-muted">Упражнений не осталось.</p>}
      </div>
      <div className="sticky bottom-0 z-20 -mx-4 bg-card px-4 pt-2 pb-1">
        <Button variant="primary" className="min-h-14 w-full text-lg" onClick={onClose}>Готово</Button>
      </div>
    </Sheet>
  )
}
