import { useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { MUSCLE_LABELS, type Exercise, type MuscleGroup, type Session } from '../db/types'
import { Card, Header, Page, Segmented, kg, tons } from '../components/ui'
import { StackedBars } from '../components/charts'
import { Heatmap } from '../components/Heatmap'
import { exerciseHistory, pctChange, periodTotals, personalRecords, tonnageBuckets, trainingDays } from '../lib/stats'
import { DAY, fmtDate, fmtDuration, weekStart } from '../lib/dates'
import { BodyScreen } from './Body'
import { go } from '../router'

type Tab = 'overview' | 'exercises' | 'prs' | 'body'
const PR_LABEL = { weight: 'Новый вес', e1rm: 'Новый 1ПМ', reps: 'Больше повторов' }

export function StatsScreen() {
  const [tab, setTab] = useState<Tab>((sessionStorage.getItem('statsTab') as Tab) ?? 'overview')
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('done').toArray(), [], [])
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [], new Map<number, Exercise>())
  const change = (t: Tab) => {
    sessionStorage.setItem('statsTab', t)
    setTab(t)
  }
  return (
    <>
      <Header title="Статистика" />
      <Page>
        <Segmented value={tab} onChange={change} options={[['overview', 'Обзор'], ['exercises', 'Упражн.'], ['prs', 'Рекорды'], ['body', 'Тело']]} />
        {tab === 'overview' && <Overview sessions={sessions} exercises={exercises} />}
        {tab === 'exercises' && <ExerciseList sessions={sessions} exercises={exercises} />}
        {tab === 'prs' && <PRFeed sessions={sessions} exercises={exercises} />}
        {tab === 'body' && <BodyScreen />}
      </Page>
    </>
  )
}

type P = { sessions: Session[]; exercises: Map<number, Exercise> }

const PERIODS: [string, string, number | null][] = [
  ['4w', '4 нед', 4],
  ['12w', '3 мес', 12],
  ['26w', '6 мес', 26],
  ['52w', 'Год', 52],
  ['all', 'Всё', null],
]

function Delta({ cur, prev, invert }: { cur: number; prev: number; invert?: boolean }) {
  const d = pctChange(cur, prev)
  if (d === null) return null
  const good = invert ? d <= 0 : d >= 0
  return <span className={`text-xs font-semibold ${d === 0 ? 'text-muted' : good ? 'text-ok' : 'text-red-400'}`}>{d > 0 ? '▲' : d < 0 ? '▼' : '='} {Math.abs(d)}%</span>
}

function Overview({ sessions, exercises }: P) {
  const [period, setPeriod] = useState(localStorage.getItem('statsPeriod') ?? '26w')
  const changePeriod = (v: string) => {
    localStorage.setItem('statsPeriod', v)
    setPeriod(v)
  }
  const now = Date.now()
  const firstTs = sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : now
  const weeksN = PERIODS.find((p) => p[0] === period)?.[2] ?? null
  const to = now + 1
  const from = weeksN ? weekStart(now) - (weeksN - 1) * 7 * DAY : weekStart(firstTs)
  const spanWeeks = Math.max(1, Math.round((weekStart(now) - from) / (7 * DAY)) + 1)
  const cur = useMemo(() => periodTotals(sessions, from, to), [sessions, from, to])
  // previous period of the same length, right before this one (not for "all")
  const prevFrom = from - (to - from)
  const hasPrev = !!weeksN && prevFrom >= weekStart(firstTs) - 7 * DAY // the whole previous window must be inside the history
  const prev = useMemo(() => (hasPrev ? periodTotals(sessions, prevFrom, from) : null), [sessions, hasPrev, prevFrom, from])
  const unit = spanWeeks > 26 ? 'month' : 'week'
  const buckets = useMemo(() => tonnageBuckets(sessions, exercises, from, to, unit), [sessions, exercises, from, to, unit])
  // top 6 muscle groups by volume get their own color, the rest is folded into "Другое"
  const { data, keys, labels } = useMemo(() => {
    const sum = new Map<MuscleGroup, number>()
    for (const w of buckets) for (const [m, v] of Object.entries(w.byMuscle)) sum.set(m as MuscleGroup, (sum.get(m as MuscleGroup) ?? 0) + v)
    const top = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([m]) => m)
    const hasRest = sum.size > top.length
    const data = buckets.map((w) => {
      const row: Record<string, number> = { week: w.week }
      let rest = 0
      for (const [m, v] of Object.entries(w.byMuscle)) {
        if (top.includes(m as MuscleGroup)) row[m] = v
        else rest += v
      }
      if (hasRest) row.rest = rest
      return row
    })
    const labels: Record<string, string> = { ...MUSCLE_LABELS, rest: 'Другое' }
    return { data, keys: hasRest ? [...top, 'rest'] : top, labels }
  }, [buckets])
  const days = useMemo(() => trainingDays(sessions), [sessions])
  const last = buckets[buckets.length - 1]
  const perWeek = cur.count / spanWeeks

  return (
    <>
      <Segmented value={period} onChange={changePeriod} options={PERIODS.map(([k, l]) => [k, l] as [string, string])} />
      <p className="px-1 text-sm text-muted">
        {fmtDate(from)} — сегодня.{' '}
        {prev ? 'Стрелки: изменение к такому же предыдущему периоду.' : weeksN ? 'Сравнения нет: предыдущий период ещё не вошёл в историю.' : 'За всё время.'}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Тренировок" value={String(cur.count)} delta={prev && <Delta cur={cur.count} prev={prev.count} />} sub={`${perWeek.toFixed(1)} в неделю`} />
        <Stat label="Тоннаж" value={tons(cur.volume)} delta={prev && <Delta cur={cur.volume} prev={prev.volume} />} />
        <Stat label="Рабочих подходов" value={String(cur.sets)} delta={prev && <Delta cur={cur.sets} prev={prev.sets} />} />
        <Stat label="Средняя тренировка" value={cur.avgMs ? fmtDuration(cur.avgMs) : '—'} delta={prev && prev.avgMs > 0 && cur.avgMs > 0 ? <Delta cur={cur.avgMs} prev={prev.avgMs} invert /> : null} />
      </div>
      <Card>
        <p className="mb-2 font-semibold">Календарь тренировок</p>
        <Heatmap days={days} weeks={spanWeeks} />
      </Card>
      <Card>
        <p className="font-semibold">Тоннаж по {unit === 'week' ? 'неделям' : 'месяцам'}</p>
        <p className="mb-2 text-sm text-muted">Без разминочных подходов. {unit === 'week' ? 'Эта неделя' : 'Этот месяц'}: {tons(last?.total ?? 0)}.</p>
        <StackedBars data={data} keys={keys} labels={labels} unit={unit} />
        {last && last.total > 0 && (
          <div className="mt-2 space-y-1 text-sm">
            {Object.entries(last.byMuscle).sort((a, b) => b[1] - a[1]).map(([m, v]) => (
              <div key={m} className="flex justify-between"><span className="text-muted">{MUSCLE_LABELS[m as MuscleGroup]}</span><span>{tons(v)}</span></div>
            ))}
          </div>
        )}
      </Card>
    </>
  )
}

const Stat = ({ label, value, delta, sub }: { label: string; value: string; delta?: ReactNode; sub?: string }) => (
  <Card>
    <p className="text-sm text-muted">{label}</p>
    <p className="text-2xl font-bold">{value}</p>
    <p className="min-h-4 text-xs text-muted">
      {delta}
      {delta && sub ? ' · ' : ''}
      {sub}
    </p>
  </Card>
)

function ExerciseList({ sessions, exercises }: P) {
  const rows = useMemo(() => {
    return [...exercises.values()]
      .map((e) => {
        const h = exerciseHistory(sessions, e.id!)
        return { e, h, last: h[h.length - 1] }
      })
      .filter((r) => r.h.length)
      .sort((a, b) => b.last!.date - a.last!.date)
  }, [sessions, exercises])
  if (!rows.length) return <Card>Пока нет данных. Заверши первую тренировку.</Card>
  return (
    <Card className="divide-y divide-line p-0">
      {rows.map(({ e, h, last }) => (
        <button key={e.id} className="flex min-h-16 w-full items-center justify-between px-4 text-left active:bg-card2" onClick={() => go(`/stats/exercise/${e.id}`)}>
          <div>
            <p>{e.name}</p>
            <p className="text-sm text-muted">{h.length} трен. · последняя {fmtDate(last!.date)}</p>
          </div>
          <div className="text-right">
            <p className="font-semibold">{kg(Math.max(...h.map((x) => x.bestWeight)))} кг</p>
            <p className="text-xs text-muted">1ПМ {kg(Math.max(...h.map((x) => x.e1rm)))}</p>
          </div>
        </button>
      ))}
    </Card>
  )
}

function PRFeed({ sessions, exercises }: P) {
  const prs = useMemo(() => personalRecords(sessions), [sessions])
  if (!prs.length) return <Card>Рекорды появятся, когда побьёшь прошлые результаты.</Card>
  return (
    <>
      {prs.slice(0, 200).map((p, i) => (
        <Card key={i} onClick={() => go(`/history/${p.sessionId}`)}>
          <div className="flex justify-between text-sm text-muted">
            <span>{PR_LABEL[p.kind]}</span>
            <span>{fmtDate(p.date)}</span>
          </div>
          <p className="font-semibold">{exercises.get(p.exerciseId)?.name ?? '?'}</p>
          <p>
            {p.kind === 'e1rm' ? `${kg(p.value)} кг (${kg(p.weight)}×${p.reps})` : p.kind === 'weight' ? `${kg(p.weight)} кг × ${p.reps}` : `${kg(p.weight)} кг × ${p.reps}`}
            <span className="text-sm text-muted"> · было {p.kind === 'reps' ? `${p.previous} повт` : `${kg(p.previous)} кг`}</span>
          </p>
        </Card>
      ))}
    </>
  )
}
