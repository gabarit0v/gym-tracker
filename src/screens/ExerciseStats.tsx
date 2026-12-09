import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Button, Card, Header, Page, Segmented, kg, tons } from '../components/ui'
import { LineSeries, SERIES } from '../components/charts'
import { exerciseHistory } from '../lib/stats'
import { fmtDate } from '../lib/dates'
import { ExerciseForm } from './Exercises'
import { go } from '../router'

type Metric = 'e1rm' | 'bestWeight' | 'volume'

export function ExerciseStats({ id }: { id: number }) {
  const ex = useLiveQuery(() => db.exercises.get(id), [id])
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('done').toArray(), [], [])
  const [metric, setMetric] = useState<Metric>('e1rm')
  const [edit, setEdit] = useState(false)
  const h = useMemo(() => exerciseHistory(sessions, id), [sessions, id])
  if (!ex) return <Header title="Упражнение" backBtn />
  const best = h.length ? { w: Math.max(...h.map((x) => x.bestWeight)), e1: Math.max(...h.map((x) => x.e1rm)), v: Math.max(...h.map((x) => x.volume)) } : null
  const color = { e1rm: SERIES[0], bestWeight: SERIES[1], volume: SERIES[2] }[metric]
  return (
    <>
      <Header title={ex.name} backBtn right={<Button variant="ghost" onClick={() => setEdit(true)}>Изм.</Button>} />
      <Page>
        {ex.notes && <Card className="text-sm text-yellow-200">📝 {ex.notes}</Card>}
        {best ? (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Card className="p-3"><p className="text-xs text-muted">Макс. вес</p><p className="text-lg font-bold">{kg(best.w)}</p></Card>
              <Card className="p-3"><p className="text-xs text-muted">1ПМ (Эпли)</p><p className="text-lg font-bold">{kg(best.e1)}</p></Card>
              <Card className="p-3"><p className="text-xs text-muted">Объём</p><p className="text-lg font-bold">{tons(best.v)}</p></Card>
            </div>
            <Card>
              <Segmented value={metric} onChange={setMetric} options={[['e1rm', '1ПМ'], ['bestWeight', 'Вес'], ['volume', 'Объём']]} />
              <div className="mt-3">
                <LineSeries data={h.map((x) => ({ date: x.date, value: x[metric] }))} dataKey="value" unit=" кг" color={color} />
              </div>
            </Card>
            <h2 className="px-1 pt-2 font-bold">История ({h.length})</h2>
            {[...h].reverse().map((x) => (
              <Card key={x.sessionId} onClick={() => go(`/history/${x.sessionId}`)}>
                <div className="flex justify-between text-sm text-muted">
                  <span>{fmtDate(x.date)}</span>
                  <span>1ПМ {kg(x.e1rm)}</span>
                </div>
                <p>{x.sets.map((s) => `${s.type === 'warmup' ? 'Р ' : s.type === 'drop' ? 'Д ' : ''}${kg(s.weight)}×${s.reps}`).join(', ')}</p>
              </Card>
            ))}
          </>
        ) : (
          <Card>По этому упражнению ещё нет завершённых тренировок.</Card>
        )}
      </Page>
      {edit && <ExerciseForm ex={ex} onClose={() => setEdit(false)} />}
    </>
  )
}
