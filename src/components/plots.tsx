import { memo } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import { fmtMonthLong, fmtMonthYear, fmtShort } from '../lib/dates'
import { SERIES, seriesColor } from './charts'

// Everything that needs Recharts. Loaded separately, use it only through charts.tsx.
const GRID = 'var(--color-line)'
const AXIS = { fill: 'var(--color-muted)', fontSize: 12 }
const TOOLTIP = {
  contentStyle: { background: 'var(--color-card)', border: '1px solid var(--color-line)', borderRadius: 16, color: 'var(--color-fg)', boxShadow: 'var(--shadow-float)' },
  labelStyle: { color: 'var(--color-muted)' },
  itemStyle: { color: 'var(--color-fg)' },
  isAnimationActive: false,
}
const BAR_CURSOR = { fill: 'var(--color-fg)', opacity: 0.06 }
const none = () => []

// The library finds out which labels fit by measuring each of them on the page, several times per chart.
// Our labels have a known size, so we say ourselves how many to skip.
const LABEL = 58 // "27 дек." with a gap, px
const Y_AXIS = 48
const skip = (points: number, width: number) => Math.max(0, Math.ceil((points * LABEL) / Math.max(LABEL, width - Y_AXIS - 20)) - 1)
/** room for half of the last label */
const LINE_MARGIN = { top: 8, right: 24, bottom: 0, left: -6 }

interface Size {
  width: number
  height: number
}

export const LinePlot = memo(function LinePlot({ data, dataKey, unit, color, width, height }: { data: { date: number; [k: string]: number }[]; dataKey: string; unit: string; color: string } & Size) {
  return (
    <LineChart width={width} height={height} data={data} margin={LINE_MARGIN}>
      <CartesianGrid stroke={GRID} vertical={false} verticalCoordinatesGenerator={none} />
      <XAxis dataKey="date" tickFormatter={fmtShort} tick={AXIS} stroke={GRID} interval={skip(data.length, width)} />
      <YAxis tick={AXIS} stroke={GRID} domain={['auto', 'auto']} width={Y_AXIS} interval={0} />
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
  )
})

export const StackedPlot = memo(function StackedPlot({ data, keys, labels, unit, width, height }: { data: Record<string, number>[]; keys: string[]; labels: Record<string, string>; unit: 'week' | 'month' } & Size) {
  const month = unit === 'month'
  return (
    <BarChart width={width} height={height} data={data} margin={{ top: 8, right: month ? 24 : 8, bottom: 0, left: -8 }}>
      <CartesianGrid stroke={GRID} vertical={false} verticalCoordinatesGenerator={none} />
      <XAxis dataKey="week" tickFormatter={(v) => (month ? fmtMonthYear : fmtShort)(Number(v))} tick={AXIS} stroke={GRID} interval={skip(data.length, width - (month ? 40 : 0))} />
      <YAxis tick={AXIS} stroke={GRID} width={Y_AXIS} interval={0} tickFormatter={(v) => (v >= 1000 ? `${+(v / 1000).toFixed(1)}т` : v)} />
      <Tooltip {...TOOLTIP} cursor={BAR_CURSOR} labelFormatter={(v) => (month ? fmtMonthLong(Number(v)) : `Неделя с ${fmtShort(Number(v))}`)} formatter={(v, n) => [`${Math.round(Number(v))} кг`, labels[String(n)] ?? n]} />
      {keys.map((k, i) => (
        <Bar key={k} dataKey={k} stackId="a" fill={seriesColor(keys, k)} stroke="var(--color-card)" strokeWidth={1.5} radius={i === keys.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
      ))}
    </BarChart>
  )
})

export const WeekPlot = memo(function WeekPlot({ data, axis, label, width, height }: { data: { week: number; value: number }[]; axis: (v: number) => string; label: (week: number) => string } & Size) {
  return (
    <BarChart width={width} height={height} data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
      <CartesianGrid stroke={GRID} vertical={false} verticalCoordinatesGenerator={none} />
      <XAxis dataKey="week" tickFormatter={fmtShort} tick={AXIS} stroke={GRID} interval={skip(data.length, width)} />
      <YAxis tick={AXIS} stroke={GRID} width={52} tickFormatter={axis} tickCount={4} interval={0} />
      <Tooltip {...TOOLTIP} cursor={BAR_CURSOR} labelFormatter={(v) => `Неделя с ${fmtShort(Number(v))}`} formatter={(_, __, item) => [label(Number((item.payload as { week: number }).week)), '']} separator="" />
      <Bar dataKey="value" fill="var(--color-accent)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
    </BarChart>
  )
})

export const DuoPlot = memo(function DuoPlot({ a, b, names, unit, width, height }: { a: { date: number; value: number }[]; b: { date: number; value: number }[]; names: [string, string]; unit: string } & Size) {
  const rows = new Map<number, { date: number; a?: number; b?: number }>()
  for (const p of a) rows.set(p.date, { ...rows.get(p.date), date: p.date, a: p.value })
  for (const p of b) rows.set(p.date, { ...rows.get(p.date), date: p.date, b: p.value })
  const data = [...rows.values()].sort((x, y) => x.date - y.date)
  const from = data[0]?.date ?? 0
  const span = (data.at(-1)?.date ?? 0) - from
  // fewer than four different days: one label per day would repeat itself
  const ticks = span < 4 * 86400000 ? [from] : [0.08, 0.36, 0.64, 0.92].map((k) => Math.round(from + span * k))
  const dot = (n: number, color: string) => n <= 25 && { r: 4, fill: color, stroke: 'var(--color-card)', strokeWidth: 2 }
  return (
    <LineChart width={width} height={height} data={data} margin={{ ...LINE_MARGIN, right: 10 }}>
      <CartesianGrid stroke={GRID} vertical={false} verticalCoordinatesGenerator={none} />
      <XAxis dataKey="date" type="number" scale="time" domain={['dataMin', 'dataMax']} ticks={ticks} tickFormatter={fmtShort} tick={AXIS} stroke={GRID} interval={0} />
      <YAxis tick={AXIS} stroke={GRID} domain={['auto', 'auto']} width={Y_AXIS} interval={0} />
      <Tooltip {...TOOLTIP} cursor={{ stroke: GRID }} labelFormatter={(v) => fmtShort(Number(v))} formatter={(v, k) => [`${v}${unit}`, k === 'a' ? names[0] : names[1]]} />
      {(['a', 'b'] as const).map((k, i) => (
        <Line key={k} type="monotone" dataKey={k} stroke={SERIES[i]} strokeWidth={2.5} strokeLinecap="round" dot={dot((i ? b : a).length, SERIES[i])} activeDot={{ r: 6, stroke: 'var(--color-card)', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
      ))}
    </LineChart>
  )
})
