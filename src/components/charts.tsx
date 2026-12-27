import { lazy, startTransition, Suspense, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import type * as Plots from './plots'

// Categorical palette in a fixed order, with separate steps for dark and light themes (see index.css)
export const SERIES = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `var(--color-series-${n})`)
export const OTHER = 'var(--color-series-other)'
export const seriesColor = (keys: string[], key: string) => (keys.includes(key) && key !== 'rest' ? SERIES[keys.indexOf(key) % SERIES.length] : OTHER)

// ---------- the chart library ----------
// A third of the whole app, so it lives in its own file and does not slow down the start.
// It is loaded quietly soon after the start (see preloadCharts), before anybody opens a chart.
const RELOADED = 'charts-reload'
const load = async () => {
  try {
    const m = await import('./plots')
    sessionStorage.removeItem(RELOADED)
    return m
  } catch (e) {
    // the app was updated while it was open and the old file is gone: start the new version, but only once
    if (navigator.onLine !== false && !sessionStorage.getItem(RELOADED)) {
      sessionStorage.setItem(RELOADED, '1')
      window.location.reload()
    }
    throw e
  }
}
const Broken = () => <p className="flex h-full items-center justify-center text-sm text-muted">График временно недоступен. Перезапустите приложение.</p>
const plot = <K extends keyof typeof Plots>(name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] as ComponentType<any> }), () => ({ default: Broken as ComponentType<any> }))) // eslint-disable-line @typescript-eslint/no-explicit-any
const Line = plot('LinePlot')
const Stacked = plot('StackedPlot')
const Week = plot('WeekPlot')
const Duo = plot('DuoPlot')

export function preloadCharts() {
  const t = setTimeout(() => void import('./plots').catch(() => undefined), 2500)
  return () => clearTimeout(t)
}

/** Tells a chart its width once, instead of letting the library measure itself again and again */
function Sized({ height, children }: { height: number; children: (width: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <div ref={box} style={{ height }}>{width > 0 && children(width)}</div>
}

/**
 * Draws a chart in smoothly: a curtain in the card color slides off it.
 * The chart itself is painted once, which is much cheaper than animating every point.
 * Change `id` to play it again.
 * Building a chart is heavy for a slow phone, so it starts only after the screen has slid in;
 * until then a box of the given `height` keeps the page from jumping.
 */
export function Reveal({ id, from = 'left', height, children }: { id?: string; from?: 'left' | 'bottom'; height?: number; children: ReactNode }) {
  const [ready, setReady] = useState(height === undefined) // light content is shown at once
  useEffect(() => {
    // a transition is rendered in small pieces, taps keep working meanwhile
    const t = setTimeout(() => startTransition(() => setReady(true)), 280)
    return () => clearTimeout(t)
  }, [])
  const empty = <div style={{ height }} />
  if (!ready) return empty
  return (
    <Suspense fallback={empty}>
      <div className="relative">
        {children}
        <div key={id} aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-card ${from === 'left' ? 'wipe-x' : 'wipe-y'}`} />
      </div>
    </Suspense>
  )
}

export function LineSeries({ data, dataKey, unit = '', color = SERIES[0], height = 200, id }: { data: { date: number; [k: string]: number }[]; dataKey: string; unit?: string; color?: string; height?: number; id?: string }) {
  return (
    <Reveal id={id} height={height}>
      <Sized height={height}>{(width) => <Line {...{ data, dataKey, unit, color, width, height }} />}</Sized>
    </Reveal>
  )
}

export function StackedBars({ data, keys, labels, unit = 'week', height = 190 }: { data: Record<string, number>[]; keys: string[]; labels: Record<string, string>; unit?: 'week' | 'month'; height?: number }) {
  return (
    <>
      <Reveal from="bottom" height={height} id={`${unit}${data.length}`}>
        <Sized height={height}>{(width) => <Stacked {...{ data, keys, labels, unit, width, height }} />}</Sized>
      </Reveal>
      {/* plain HTML: the built-in legend makes the chart lay itself out twice */}
      <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted">
        {keys.map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: seriesColor(keys, k) }} />
            {labels[k] ?? k}
          </span>
        ))}
      </div>
    </>
  )
}

/** One measure per week, in the accent color */
export function WeekBars({ data, axis, label, id, height = 180 }: { data: { week: number; value: number }[]; axis: (v: number) => string; label: (week: number) => string; id?: string; height?: number }) {
  return (
    <Reveal from="bottom" id={id} height={height}>
      <Sized height={height}>{(width) => <Week {...{ data, axis, label, width, height }} />}</Sized>
    </Reveal>
  )
}

/** Two people on one time axis. Their workouts are on different days, so each line has its own points. */
export function DuoLines({ a, b, names, unit, id, height = 220 }: { a: { date: number; value: number }[]; b: { date: number; value: number }[]; names: [string, string]; unit: string; id?: string; height?: number }) {
  return (
    <Reveal id={id} height={height}>
      <Sized height={height}>{(width) => <Duo {...{ a, b, names, unit, width, height }} />}</Sized>
    </Reveal>
  )
}
