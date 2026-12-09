import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { MUSCLE_LABELS, type Exercise, type MuscleGroup, type Session } from '../db/types'
import { Card, Header, Page, Segmented, kg, tons } from '../components/ui'
import { StackedBars } from '../components/charts'
import { Heatmap } from '../components/Heatmap'
import { exerciseHistory, personalRecords, sessionSetCount, sessionVolume, trainingDays, weeklyTonnage } from '../lib/stats'
import { fmtDate, fmtDuration } from '../lib/dates'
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

function Overview({ sessions, exercises }: P) {
  const totals = useMemo(() => {
    const time = sessions.reduce((a, s) => a + (s.finishedAt ? s.finishedAt - s.startedAt : 0), 0)
    return {
      count: sessions.length,
      volume: sessions.reduce((a, s) => a + sessionVolume(s), 0),
      sets: sessions.reduce((a, s) => a + sessionSetCount(s), 0),
      time,
      avg: sessions.length ? time / sessions.length : 0,
    }
  }, [sessions])
  const weeks = useMemo(() => weeklyTonnage(sessions, exercises, 12), [sessions, exercises])
  // top 6 muscle groups by volume get their own color, the rest is folded into "Другое"
  const { data, keys, labels } = useMemo(() => {
    const sum = new Map<MuscleGroup, number>()
    for (const w of weeks) for (const [m, v] of Object.entries(w.byMuscle)) sum.set(m as MuscleGroup, (sum.get(m as MuscleGroup) ?? 0) + v)
    const top = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([m]) => m)
    const hasRest = sum.size > top.length
    const data = weeks.map((w) => {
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
  }, [weeks])
  const days = useMemo(() => trainingDays(sessions), [sessions])
  const thisWeek = weeks[weeks.length - 1]

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Тренировок" value={String(totals.count)} />
        <Stat label="Тоннаж за всё время" value={tons(totals.volume)} />
        <Stat label="Рабочих подходов" value={String(totals.sets)} />
        <Stat label="Средняя тренировка" value={totals.avg ? fmtDuration(totals.avg) : '—'} />
      </div>
      <Card>
        <p className="mb-2 font-semibold">Календарь тренировок</p>
        <Heatmap days={days} />
      </Card>
      <Card>
        <p className="font-semibold">Тоннаж по неделям</p>
        <p className="mb-2 text-sm text-muted">Эта неделя: {tons(thisWeek?.total ?? 0)}. Без разминочных подходов.</p>
        <StackedBars data={data} keys={keys} labels={labels} />
        {thisWeek && thisWeek.total > 0 && (
          <div className="mt-2 space-y-1 text-sm">
            {Object.entries(thisWeek.byMuscle).sort((a, b) => b[1] - a[1]).map(([m, v]) => (
              <div key={m} className="flex justify-between"><span className="text-muted">{MUSCLE_LABELS[m as MuscleGroup]}</span><span>{tons(v)}</span></div>
            ))}
          </div>
        )}
      </Card>
    </>
  )
}

const Stat = ({ label, value }: { label: string; value: string }) => (
  <Card>
    <p className="text-sm text-muted">{label}</p>
    <p className="text-2xl font-bold">{value}</p>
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
