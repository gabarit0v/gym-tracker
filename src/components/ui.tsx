import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { back } from '../router'
import { useLens } from '../lib/lens'
import { bump, haptic, useFlip, useLeave } from '../lib/motion'
import { BackIcon, CloseIcon } from './icons'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent font-semibold shadow-soft',
  secondary: 'bg-card2 text-fg font-medium',
  ghost: 'bg-transparent text-accent font-medium',
  danger: 'bg-danger/12 text-danger font-medium',
}

export function Button({ variant = 'secondary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...p} className={`min-h-12 rounded-2xl px-4 text-base disabled:opacity-40 ${VARIANTS[variant]} ${className}`} />
}

/** Round button with an icon */
export function IconButton({ label, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button aria-label={label} {...p} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-25 ${className}`} />
}

export function Card({ children, className = '', onClick, flip }: { children: ReactNode; className?: string; onClick?: () => void; /** id for smooth reordering, see Page */ flip?: string | number }) {
  const cls = `rounded-3xl bg-card shadow-soft ${/\bp-\d/.test(className) ? '' : 'p-4'} ${className}`
  if (!onClick) return <div className={cls} data-flip={flip}>{children}</div>
  return (
    <div
      data-flip={flip}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onClick()}
      className={`tap-soft cursor-pointer ${cls}`}
    >
      {children}
    </div>
  )
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="px-1 pt-4 text-xl font-bold tracking-tight">{children}</h2>
}

/**
 * Sticky top bar. Main screens (no back button) get a large title under the bar,
 * which moves into the bar once it is scrolled away. The glass background appears only over content.
 */
export function Header({ title, backBtn, right }: { title: ReactNode; backBtn?: boolean; right?: ReactNode }) {
  const large = !backBtn
  const bar = useRef<HTMLElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting), { rootMargin: `-${bar.current!.offsetHeight}px 0px 0px 0px` })
    io.observe(mark.current!)
    return () => io.disconnect()
  }, [])
  return (
    <>
      <header ref={bar} className="pt-safe sticky top-0 z-20">
        <div className={`glass t-spring absolute inset-0 border-b border-line ${stuck ? 'opacity-100' : 'opacity-0'}`} />
        <div className="relative mx-auto flex min-h-13 max-w-xl items-center gap-1 px-3">
          {backBtn && (
            <IconButton label="Назад" onClick={back} className="-ml-2 text-accent">
              <BackIcon size={28} />
            </IconButton>
          )}
          {large ? (
            <span aria-hidden="true" className={`t-spring flex-1 truncate px-1 text-lg font-semibold ${stuck ? '' : 'translate-y-2 opacity-0'}`}>{title}</span>
          ) : (
            <h1 className="enter flex-1 truncate text-lg font-semibold">{title}</h1>
          )}
          {right}
        </div>
      </header>
      <div ref={mark} className={large ? 'mx-auto max-w-xl px-4 pb-2' : 'h-px'}>
        {large && <h1 className="enter truncate text-[2.125rem] leading-tight font-bold tracking-tight">{title}</h1>}
      </div>
    </>
  )
}

/** `flip`: change this string when the order of cards changes, and cards with a `flip` id will glide to new places */
export function Page({ children, flip }: { children: ReactNode; flip?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useFlip(ref, flip)
  return <div ref={ref} className="stagger page-bottom mx-auto max-w-xl space-y-3 px-3 pt-1">{children}</div>
}

/** Grey blocks while data is being read. Invisible for the first moments, so fast loads do not flicker. */
export function Skeleton({ heights = [140, 84, 84] }: { heights?: number[] }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {heights.map((h, i) => <div key={i} className="skeleton rounded-3xl bg-card" style={{ height: h }} />)}
    </div>
  )
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div className="mb-1 flex h-16 w-16 items-center justify-center rounded-full bg-accent/12 text-accent">{icon}</div>
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="text-muted">{children}</div>}
    </div>
  )
}

/** Digits roll like on a mechanical counter when the text changes. `intro` also rolls them up from zero on first show. */
export function Rolling({ text, className = '', intro }: { text: string; className?: string; intro?: boolean }) {
  const [ready, setReady] = useState(!intro)
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])
  const chars = [...text]
  return (
    <span className={`tabular-nums ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex leading-[1.15]">
        {chars.map((c, i) =>
          /\d/.test(c) ? (
            // key counts from the right: units stay units when the number gets longer
            <span key={`d${chars.length - i}`} className="h-[1.15em] overflow-hidden">
              <span className="t-spring flex flex-col" style={{ transform: `translateY(-${ready ? +c * 10 : 0}%)` }}>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <span key={d}>{d}</span>)}
              </span>
            </span>
          ) : (
            <span key={`c${chars.length - i}`} className="whitespace-pre">{c}</span>
          ),
        )}
      </span>
    </span>
  )
}

/**
 * Numeric text field. Keeps the raw string while typing (so "72." or "" are allowed)
 * and reports a number only when it parses.
 */
export function NumField({
  value, onChange, placeholder, className = '', step, allowEmpty, big,
}: {
  value: number | null | undefined
  onChange: (v: number | null) => void
  placeholder?: string
  className?: string
  step?: 'int' | 'dec'
  allowEmpty?: boolean
  /** large bold digits, readable from a distance */
  big?: boolean
}) {
  const fmt = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '' : String(v))
  const [raw, setRaw] = useState(fmt(value))
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const parsed = parseFloat(raw.replace(',', '.'))
    if (value !== parsed && !(value == null && raw === '')) {
      setRaw(fmt(value))
      if (document.activeElement !== input.current) bump(input.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      ref={input}
      inputMode={step === 'int' ? 'numeric' : 'decimal'}
      value={raw}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const v = e.target.value.replace(',', '.')
        if (!/^\d*\.?\d*$/.test(v)) return
        setRaw(v)
        if (v === '') onChange(allowEmpty ? null : 0)
        else if (!v.endsWith('.')) onChange(parseFloat(v))
      }}
      className={`h-12 w-full min-w-0 rounded-xl bg-card2 text-center tabular-nums outline-none focus:ring-2 focus:ring-accent ${big ? 'text-2xl font-bold tracking-tight' : 'text-lg'} ${className}`}
    />
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-muted">{label}</span>
      {children}
    </label>
  )
}

export const inputCls = 'h-12 w-full min-w-0 rounded-xl bg-card2 px-3 text-base outline-none focus:ring-2 focus:ring-accent disabled:opacity-60'

export const areaCls = 'min-h-24 w-full rounded-2xl bg-card2 p-3 text-base outline-none focus:ring-2 focus:ring-accent'

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => {
        haptic()
        onChange(!checked)
      }}
      className="tap-soft flex min-h-12 w-full items-center justify-between gap-3 text-left"
    >
      <span>{label}</span>
      <span className="relative h-8 w-13 shrink-0 overflow-hidden rounded-full bg-line">
        <span className={`t-spring absolute inset-0 bg-accent ${checked ? '' : 'opacity-0'}`} />
        <span className={`t-spring absolute top-0.5 left-0.5 h-7 w-7 rounded-full bg-white shadow-soft ${checked ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return open ? <SheetBody onClose={onClose} title={title}>{children}</SheetBody> : null
}

let openSheets = 0

function SheetBody({ onClose, title, children }: { onClose: () => void; title: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const shade = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose

  useLeave(root, (node) => {
    const [shadeEl, panelEl] = node.children as unknown as HTMLElement[]
    node.style.zIndex = '49' // a sheet opened in its place must be on top
    panelEl.classList.remove('sheet-in')
    shadeEl.classList.remove('fade-in')
    shadeEl.animate([{ opacity: shadeEl.style.opacity || 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' })
    return panelEl.animate([{ transform: panelEl.style.transform || 'translateY(0)' }, { transform: 'translateY(100%)' }], { duration: 260, easing: 'cubic-bezier(0.4, 0, 0.7, 0.6)', fill: 'forwards' })
  })

  // the page under the sheet must not scroll
  useEffect(() => {
    if (++openSheets === 1) document.documentElement.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    return () => {
      if (--openSheets === 0) document.documentElement.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  // swipe down to close. Plain DOM listeners: React's touchmove cannot call preventDefault.
  useEffect(() => {
    const el = panel.current!
    let from = 0, side = 0, dy = 0, last = 0, lastT = 0, speed = 0
    let state: 'no' | 'maybe' | 'drag' = 'no'
    const start = (e: TouchEvent) => {
      const t = e.touches[0]
      const ok = e.touches.length === 1 && el.scrollTop <= 0 && !(e.target as Element).closest('textarea, select, [data-drag]')
      state = ok ? 'maybe' : 'no'
      from = last = t.clientY
      side = t.clientX
      lastT = e.timeStamp
      dy = speed = 0
    }
    const move = (e: TouchEvent) => {
      if (state === 'no') return
      const { clientX: x, clientY: y } = e.touches[0]
      if (state === 'maybe') {
        if (y < from || Math.abs(x - side) > Math.abs(y - from) + 4) {
          state = 'no' // scrolling the content or moving sideways
          return
        }
        if (y - from > 6) {
          state = 'drag'
          from = y
          el.getAnimations().forEach((a) => a.finish())
          el.style.transition = 'none'
        }
      }
      if (e.cancelable) e.preventDefault()
      if (state !== 'drag') return
      dy = Math.max(0, y - from)
      speed = (y - last) / Math.max(1, e.timeStamp - lastT)
      last = y
      lastT = e.timeStamp
      el.style.transform = `translateY(${dy}px)`
      shade.current!.style.opacity = String(Math.max(0, 1 - dy / el.offsetHeight))
    }
    const end = (e: TouchEvent) => {
      if (state !== 'drag') return
      state = 'no'
      if (e.type === 'touchend' && (dy > Math.min(140, el.offsetHeight / 3) || speed > 0.5)) {
        close.current()
        return
      }
      el.style.transition = '' // t-spring brings it back
      el.style.transform = ''
      shade.current!.style.opacity = ''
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

  // rendered into body: a moving parent would otherwise drag the fixed sheet along
  return createPortal(
    <div ref={root} className="fixed inset-0 z-50 flex items-end justify-center" onClick={(e) => e.stopPropagation()}>
      <div ref={shade} className="fade-in absolute inset-0 bg-black/55" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-scroll
        className="sheet-in t-spring pb-safe relative max-h-[88dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-[1.75rem] bg-card shadow-float"
      >
        <div className="sticky top-0 z-10 bg-card pt-2">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-line" />
          <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-2">
            <h2 className="min-w-0 text-xl font-bold tracking-tight">{title}</h2>
            <IconButton label="Закрыть" onClick={onClose} className="-mr-1 bg-card2 text-muted">
              <CloseIcon size={20} />
            </IconButton>
          </div>
        </div>
        <div className="space-y-3 px-4 pt-1 pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const at = options.findIndex(([v]) => v === value)
  const { lens, row, hover, bind, handled } = useLens({ count: options.length, index: at, grow: 1.06, onSelect: (i) => options[i][0] !== value && onChange(options[i][0]) })
  const lit = hover ?? at
  return (
    <div className="rounded-2xl bg-fg/8 p-1">
      {/* pan-y: a vertical swipe still scrolls the page */}
      <div ref={row} {...bind} className="relative grid touch-pan-y auto-cols-fr grid-flow-col select-none">
        <div ref={lens} className={`absolute inset-y-0 left-0 rounded-xl bg-thumb shadow-soft ${at < 0 && hover === null ? 'opacity-0' : ''}`} style={{ width: `${100 / options.length}%` }} />
        {options.map(([v, l], i) => (
          <button
            key={v}
            aria-pressed={value === v}
            onClick={() => !handled() && onChange(v)}
            className={`no-press relative min-h-11 rounded-xl px-1 text-sm leading-tight font-semibold ${i === lit ? 'text-fg' : 'text-muted'}`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Small choice buttons that wrap to several lines */
export function Chip({ on, children, onClick, className = '' }: { on: boolean; children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button aria-pressed={on} onClick={onClick} className={`min-h-11 rounded-full px-4 text-sm font-semibold ${on ? 'bg-accent text-on-accent' : 'bg-card2 text-muted'} ${className}`}>
      {children}
    </button>
  )
}

export const kg = (n: number) => `${Math.round(n * 100) / 100}`
export const tons = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} т` : `${Math.round(n)} кг`)

/** How many things wait for an answer. Nothing when there are none. */
export function CountBadge({ n, label, className = '' }: { n: number; label: string; className?: string }) {
  if (!n) return null
  return <span className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-accent px-1.5 text-sm font-bold text-on-accent ${className}`}>{n > 99 ? '99+' : n}<span className="sr-only"> {label}</span></span>
}
