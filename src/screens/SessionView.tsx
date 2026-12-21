import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, Session, SessionExercise, SetEntry, SetType } from '../db/types'
import { Button, Card, Field, Header, NumField, Page, inputCls, kg, tons } from '../components/ui'
import { ExercisePicker } from '../components/ExercisePicker'
import { fmtDate, fmtDuration } from '../lib/dates'
import { fromInputValue, toInputValue } from '../lib/datetime'
import { epley1RM } from '../lib/oneRm'
import { personalRecords, sessionVolume } from '../lib/stats'
import { uid } from '../lib/id'
import { back, go } from '../router'

const PR_LABEL = { weight: 'вес', e1rm: '1ПМ', reps: 'повторы' }
const NEXT_TYPE: Record<SetType, SetType> = { normal: 'warmup', warmup: 'drop', drop: 'normal' }
const TYPE_LABEL: Record<SetType, string> = { normal: '', warmup: 'Р', drop: 'Д' }

export function SessionView({ id }: { id: number }) {
  const saved = useLiveQuery(() => db.sessions.get(id), [id])
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [], new Map<number, Exercise>())
  const prs = useLiveQuery(async () => personalRecords(await db.sessions.toArray()).filter((p) => p.sessionId === id), [id], [])
  const [draft, setDraft] = useState<Session | null>(null)

  // leave edit mode if another session is opened
  useEffect(() => setDraft(null), [id])

  if (!saved) return <Header title="Тренировка" backBtn />
  if (draft) return <Editor draft={draft} setDraft={setDraft} exercises={exercises} onCancel={() => setDraft(null)} />

  const s = saved
  return (
    <>
      <Header title={s.dayName ?? 'Тренировка'} backBtn right={<Button variant="ghost" onClick={() => setDraft(structuredClone(s))}>Изменить</Button>} />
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

function Editor({ draft, setDraft, exercises, onCancel }: { draft: Session; setDraft: (s: Session) => void; exercises: Map<number, Exercise>; onCancel: () => void }) {
  const [picker, setPicker] = useState(false)
  const duration = draft.finishedAt ? Math.max(0, Math.round((draft.finishedAt - draft.startedAt) / 60000)) : null

  const updateEx = (uid: string, f: (e: SessionExercise) => SessionExercise) => setDraft({ ...draft, exercises: draft.exercises.map((e) => (e.uid === uid ? f(e) : e)) })
  const updateSet = (uid: string, i: number, patch: Partial<SetEntry>) => updateEx(uid, (e) => ({ ...e, sets: e.sets.map((st, k) => (k === i ? { ...st, ...patch } : st)) }))

  const setStart = (v: string) => {
    const ts = fromInputValue(v)
    if (Number.isNaN(ts)) return
    // keep the duration when the start moves
    const dur = draft.finishedAt ? draft.finishedAt - draft.startedAt : null
    setDraft({ ...draft, startedAt: ts, ...(dur != null ? { finishedAt: ts + dur } : {}) })
  }
  const setDuration = (min: number | null) => {
    if (min == null) return
    setDraft({ ...draft, finishedAt: draft.startedAt + Math.max(0, min) * 60000 })
  }

  const addExercise = (ex: Exercise) =>
    setDraft({
      ...draft,
      exercises: [
        ...draft.exercises,
        {
          uid: uid(), exerciseId: ex.id!, repMin: ex.repMin, repMax: ex.repMax, restSec: ex.restSec,
          sets: [{ weight: 0, reps: ex.repMin, type: 'normal', done: true, rpe: null }],
        },
      ],
    })

  const save = async () => {
    // drop empty exercises and sets without reps
    const cleaned = draft.exercises
      .map((e) => ({ ...e, sets: e.sets.filter((x) => x.reps > 0).map((x) => ({ ...x, done: true })) }))
      .filter((e) => e.sets.length > 0)
    await db.sessions.put({ ...draft, exercises: cleaned })
    onCancel()
  }

  return (
    <>
      <Header title="Правка тренировки" backBtn={false} right={<Button variant="ghost" onClick={onCancel}>Отмена</Button>} />
      <Page>
        <Card className="space-y-3">
          <Field label="Начало">
            <input type="datetime-local" className={inputCls} value={toInputValue(draft.startedAt)} onChange={(e) => setStart(e.target.value)} />
          </Field>
          {duration != null && (
            <Field label="Длительность, минут">
              <NumField step="int" value={duration} onChange={setDuration} />
            </Field>
          )}
          <Field label="Название дня">
            <input className={inputCls} value={draft.dayName ?? ''} onChange={(e) => setDraft({ ...draft, dayName: e.target.value })} />
          </Field>
        </Card>

        {draft.exercises.map((ex) => (
          <Card key={ex.uid}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-semibold">{exercises.get(ex.exerciseId)?.name ?? '?'}</p>
              <button
                className="h-10 rounded-lg px-3 text-sm text-red-400 active:bg-card2"
                onClick={() => confirm('Убрать упражнение из тренировки?') && setDraft({ ...draft, exercises: draft.exercises.filter((e) => e.uid !== ex.uid) })}
              >
                Убрать
              </button>
            </div>
            <div className="grid grid-cols-[2rem_1fr_1fr_1fr_2.5rem] items-center gap-1.5 text-center text-xs text-muted">
              <span>#</span><span>кг</span><span>повт</span><span>RPE</span><span />
            </div>
            {ex.sets.map((st, i) => (
              <div key={i} className="mt-1.5 grid grid-cols-[2rem_1fr_1fr_1fr_2.5rem] items-center gap-1.5">
                <button
                  className={`h-12 rounded-lg text-sm font-bold ${st.type === 'warmup' ? 'text-yellow-400' : st.type === 'drop' ? 'text-fuchsia-400' : 'text-muted'}`}
                  onClick={() => updateSet(ex.uid, i, { type: NEXT_TYPE[st.type] })}
                  title="Тип подхода: обычный / разминка / дроп"
                >
                  {TYPE_LABEL[st.type] || ex.sets.slice(0, i + 1).filter((x) => x.type === 'normal').length}
                </button>
                <NumField value={st.weight} onChange={(v) => updateSet(ex.uid, i, { weight: v ?? 0 })} />
                <NumField value={st.reps} step="int" onChange={(v) => updateSet(ex.uid, i, { reps: v ?? 0 })} />
                <NumField value={st.rpe ?? null} allowEmpty onChange={(v) => updateSet(ex.uid, i, { rpe: v })} placeholder="—" className="text-muted" />
                <button className="h-12 rounded-lg text-lg text-red-400 active:bg-card2" aria-label="Удалить подход" onClick={() => updateEx(ex.uid, (e) => ({ ...e, sets: e.sets.filter((_, k) => k !== i) }))}>
                  ✕
                </button>
              </div>
            ))}
            <Button
              className="mt-3 w-full"
              onClick={() => {
                const last = ex.sets[ex.sets.length - 1]
                updateEx(ex.uid, (e) => ({ ...e, sets: [...e.sets, { weight: last?.weight ?? 0, reps: last?.reps ?? e.repMin, type: 'normal', done: true, rpe: null }] }))
              }}
            >
              + Подход
            </Button>
          </Card>
        ))}

        <Button className="w-full" onClick={() => setPicker(true)}>+ Добавить упражнение</Button>
        <textarea
          className="min-h-24 w-full rounded-xl bg-card p-3 outline-none focus:ring-2 focus:ring-accent"
          placeholder="Заметка к тренировке"
          value={draft.notes}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
        <Button variant="primary" className="w-full" onClick={save}>Сохранить</Button>
        <Button className="w-full" onClick={onCancel}>Отмена</Button>
      </Page>
      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={addExercise} />
    </>
  )
}
