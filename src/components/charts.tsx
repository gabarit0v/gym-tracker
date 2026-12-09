import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmtShort } from '../lib/dates'

// Dark-mode categorical palette, fixed order (validated set from the dataviz guidelines)
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
export const OTHER = '#6b7280'
const AXIS = { stroke: '#9aa3b2', fontSize: 12 }
const TOOLTIP = {
  contentStyle: { background: '#1d2128', border: '1px solid #2a2f38', borderRadius: 12, color: '#eef1f5' },
  labelStyle: { color: '#9aa3b2' },
}

export function LineSeries({ data, dataKey, unit = '', color = SERIES[0], height = 200 }: { data: { date: number; [k: string]: number }[]; dataKey: string; unit?: string; color?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
        <CartesianGrid stroke="#2a2f38" vertical={false} />
        <XAxis dataKey="date" tickFormatter={fmtShort} tick={AXIS} stroke="#2a2f38" minTickGap={24} />
        <YAxis tick={AXIS} stroke="#2a2f38" domain={['auto', 'auto']} width={48} />
        <Tooltip {...TOOLTIP} labelFormatter={(v) => fmtShort(Number(v))} formatter={(v) => [`${v}${unit}`, '']} />
        <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} dot={{ r: 4, fill: color, stroke: '#15181d', strokeWidth: 2 }} activeDot={{ r: 6 }} connectNulls isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

export function StackedBars({ data, keys, labels, unit = 'week', height = 240 }: { data: Record<string, number>[]; keys: string[]; labels: Record<string, string>; unit?: 'week' | 'month'; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
        <CartesianGrid stroke="#2a2f38" vertical={false} />
        <XAxis dataKey="week" tickFormatter={(v) => (unit === 'month' ? new Date(Number(v)).toLocaleDateString('ru-RU', { month: 'short', year: '2-digit' }) : fmtShort(Number(v)))} tick={AXIS} stroke="#2a2f38" minTickGap={16} />
        <YAxis tick={AXIS} stroke="#2a2f38" width={48} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}т` : v)} />
        <Tooltip {...TOOLTIP} cursor={{ fill: '#ffffff10' }} labelFormatter={(v) => (unit === 'month' ? new Date(Number(v)).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }) : `Неделя с ${fmtShort(Number(v))}`)} formatter={(v, n) => [`${Math.round(Number(v))} кг`, labels[String(n)] ?? n]} />
        <Legend formatter={(v) => <span style={{ color: '#9aa3b2', fontSize: 12 }}>{labels[v] ?? v}</span>} />
        {keys.map((k, i) => (
          <Bar key={k} dataKey={k} stackId="a" fill={k === 'rest' ? OTHER : SERIES[i % SERIES.length]} stroke="#15181d" strokeWidth={1} radius={i === keys.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}
