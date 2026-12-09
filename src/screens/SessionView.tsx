import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Button, Card, Header, Page, kg, tons } from '../components/ui'
import { fmtDate, fmtDuration } from '../lib/dates'
import { epley1RM } from '../lib/oneRm'
import { personalRecords, sessionVolume } from '../lib/stats'
import { back, go } from '../router'

const PR_LABEL = { weight: 'вес', e1rm: '1ПМ', reps: 'повторы' }

export function SessionView({ id }: { id: number }) {
  const s = useLiveQuery(() => db.sessions.get(id), [id])
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [], new Map())
  const prs = useLiveQuery(async () => personalRecords(await db.sessions.toArray()).filter((p) => p.sessionId === id), [id], [])
  if (!s) return <Header title="Тренировка" backBtn />
  return (
    <>
      <Header title={s.dayName ?? 'Тренировка'} backBtn />
      <Page>
        <Card>
          <p>{fmtDate(s.startedAt)}{s.finishedAt ? ` · ${fmtDuration(s.finishedAt - s.startedAt)}` : ''}</p>
          <p className="text-sm text-muted">{s.programName} · тоннаж {tons(sessionVolume(s))}</p>
          {s.notes && <p className="mt-2 whitespace-pre-wrap text-sm">{s.notes}</p>}
        </Card>
        {prs.length > 0 && (
          <Card className="ring-1 ring-accent/60">
            <p className="mb-1 font-semibold">🏆 Рекорды: {prs.length}</p>
            {prs.map((p, i) => (
              <p key={i} className="text-sm">
                {exercises.get(p.exerciseId)?.name}: {PR_LABEL[p.kind]} {p.kind === 'reps' ? `${kg(p.weight)}×${p.reps}` : kg(p.value)} (было {kg(p.previous)})
              </p>
            ))}
          </Card>
        )}
        {s.exercises.map((e) => (
          <Card key={e.uid} onClick={() => go(`/stats/exercise/${e.exerciseId}`)}>
            <p className="mb-1 font-semibold">{exercises.get(e.exerciseId)?.name ?? '?'}</p>
            {e.sets.map((st, i) => (
              <p key={i} className="flex justify-between text-sm">
                <span>
                  {st.type === 'warmup' ? 'Р' : st.type === 'drop' ? 'Д' : i + 1}. {kg(st.weight)} кг × {st.reps}
                  {st.rpe ? ` @${st.rpe}` : ''}
                </span>
                <span className="text-muted">1ПМ {kg(epley1RM(st.weight, st.reps))}</span>
              </p>
            ))}
          </Card>
        ))}
        <Button
          variant="danger"
          className="w-full"
          onClick={async () => {
            if (!confirm('Удалить эту тренировку из истории?')) return
            await db.sessions.delete(id)
            back()
          }}
        >
          Удалить тренировку
        </Button>
      </Page>
    </>
  )
}
