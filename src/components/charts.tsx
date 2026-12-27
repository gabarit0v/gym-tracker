import { startTransition, useEffect, useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmtShort } from '../lib/dates'

// Categorical palette in a fixed order, with separate steps for dark and light themes (see index.css)
export const SERIES = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `var(--color-series-${n})`)
export const OTHER = 'var(--color-series-other)'
export const seriesColor = (keys: string[], key: string) => (keys.includes(key) && key !== 'rest' ? SERIES[keys.indexOf(key) % SERIES.length] : OTHER)

const GRID = 'var(--color-line)'
const AXIS = { fill: 'var(--color-muted)', fontSize: 12 }
const TOOLTIP = {
  contentStyle: { background: 'var(--color-card)', border: '1px solid var(--color-line)', borderRadius: 16, color: 'var(--color-fg)', boxShadow: 'var(--shadow-float)' },
  labelStyle: { color: 'var(--color-muted)' },
  itemStyle: { color: 'var(--color-fg)' },
  isAnimationActive: false,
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
  if (!ready) return <div style={{ height }} />
  return (
    <div className="relative">
      {children}
      <div key={id} aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-card ${from === 'left' ? 'wipe-x' : 'wipe-y'}`} />
    </div>
  )
}

export function LineSeries({ data, dataKey, unit = '', color = SERIES[0], height = 200, id }: { data: { date: number; [k: string]: number }[]; dataKey: string; unit?: string; color?: string; height?: number; id?: string }) {
  return (
    <Reveal id={id} height={height}>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -6 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmtShort} tick={AXIS} stroke={GRID} minTickGap={24} />
          <YAxis tick={AXIS} stroke={GRID} domain={['auto', 'auto']} width={48} />
          <Tooltip {...TOOLTIP} cursor={{ stroke: GRID }} labelFormatter={(v) => fmtShort(Number(v))} formatter={(v) => [`${v}${unit}`, '']} />
          <Line
            type="monotone"
            dataKey={dataKey}
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
            dot={data.length <= 40 && { r: 4, fill: color, stroke: 'var(--color-card)', strokeWidth: 2 }}
            activeDot={{ r: 6, stroke: 'var(--color-card)', strokeWidth: 2 }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </Reveal>
  )
}

export function StackedBars({ data, keys, labels, unit = 'week', height = 190 }: { data: Record<string, number>[]; keys: string[]; labels: Record<string, string>; unit?: 'week' | 'month'; height?: number }) {
  return (
    <>
      <Reveal from="bottom" height={height} id={`${unit}${data.length}`}>
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="week" tickFormatter={(v) => (unit === 'month' ? new Date(Number(v)).toLocaleDateString('ru-RU', { month: 'short', year: '2-digit' }) : fmtShort(Number(v)))} tick={AXIS} stroke={GRID} minTickGap={16} />
            <YAxis tick={AXIS} stroke={GRID} width={48} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}т` : v)} />
            <Tooltip {...TOOLTIP} cursor={{ fill: 'var(--color-fg)', opacity: 0.06 }} labelFormatter={(v) => (unit === 'month' ? new Date(Number(v)).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }) : `Неделя с ${fmtShort(Number(v))}`)} formatter={(v, n) => [`${Math.round(Number(v))} кг`, labels[String(n)] ?? n]} />
            {keys.map((k, i) => (
              <Bar key={k} dataKey={k} stackId="a" fill={seriesColor(keys, k)} stroke="var(--color-card)" strokeWidth={1.5} radius={i === keys.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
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
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="week" tickFormatter={fmtShort} tick={AXIS} stroke={GRID} minTickGap={16} />
          <YAxis tick={AXIS} stroke={GRID} width={52} tickFormatter={axis} tickCount={4} />
          <Tooltip {...TOOLTIP} cursor={{ fill: 'var(--color-fg)', opacity: 0.06 }} labelFormatter={(v) => `Неделя с ${fmtShort(Number(v))}`} formatter={(_, __, item) => [label(Number((item.payload as { week: number }).week)), '']} separator="" />
          <Bar dataKey="value" fill="var(--color-accent)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </Reveal>
  )
}

/** Two people on one time axis. Their workouts are on different days, so each line has its own points. */
export function DuoLines({ a, b, names, unit, id, height = 220 }: { a: { date: number; value: number }[]; b: { date: number; value: number }[]; names: [string, string]; unit: string; id?: string; height?: number }) {
  const rows = new Map<number, { date: number; a?: number; b?: number }>()
  for (const p of a) rows.set(p.date, { ...rows.get(p.date), date: p.date, a: p.value })
  for (const p of b) rows.set(p.date, { ...rows.get(p.date), date: p.date, b: p.value })
  const data = [...rows.values()].sort((x, y) => x.date - y.date)
  const dot = (n: number, color: string) => n <= 25 && { r: 4, fill: color, stroke: 'var(--color-card)', strokeWidth: 2 }
  return (
    <Reveal id={id} height={height}>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 10, bottom: 0, left: -6 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={fmtShort} tick={AXIS} stroke={GRID} minTickGap={24} />
          <YAxis tick={AXIS} stroke={GRID} domain={['auto', 'auto']} width={48} />
          <Tooltip {...TOOLTIP} cursor={{ stroke: GRID }} labelFormatter={(v) => fmtShort(Number(v))} formatter={(v, k) => [`${v}${unit}`, k === 'a' ? names[0] : names[1]]} />
          {(['a', 'b'] as const).map((k, i) => (
            <Line key={k} type="monotone" dataKey={k} stroke={SERIES[i]} strokeWidth={2.5} strokeLinecap="round" dot={dot((i ? b : a).length, SERIES[i])} activeDot={{ r: 6, stroke: 'var(--color-card)', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </Reveal>
  )
}
