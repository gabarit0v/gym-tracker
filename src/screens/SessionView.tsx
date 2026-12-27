import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, Session, SessionExercise, SetEntry, SetType } from '../db/types'
import { Button, Card, Field, Header, IconButton, NumField, Page, Rolling, Skeleton, areaCls, inputCls, kg, tons } from '../components/ui'
import { confirmDialog } from '../components/dialog'
import { CloseIcon, TrophyIcon } from '../components/icons'
import { MentionText } from '../components/social/Mentions'
import { PublishCard } from '../components/social/Publish'
import { isPublished } from '../cloud/publish'
import { ExercisePicker } from '../components/ExercisePicker'
import { fmtDate, fmtDuration } from '../lib/dates'
import { fromInputValue, toInputValue } from '../lib/datetime'
import { epley1RM } from '../lib/oneRm'
import { personalRecords, sessionSetCount, sessionVolume } from '../lib/stats'
import { uid } from '../lib/id'
import { back, go } from '../router'

const PR_LABEL = { weight: 'вес', e1rm: '1ПМ', reps: 'повторы' }
const NEXT_TYPE: Record<SetType, SetType> = { normal: 'warmup', warmup: 'drop', drop: 'normal' }
const TYPE_LABEL: Record<SetType, string> = { normal: '', warmup: 'Р', drop: 'Д' }

export function SessionView({ id }: { id: number }) {
  const saved = useLiveQuery(() => db.sessions.get(id), [id])
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [])
  const prs = useLiveQuery(async () => personalRecords(await db.sessions.toArray()).filter((p) => p.sessionId === id), [id], [])
  const [draft, setDraft] = useState<Session | null>(null)

  // leave edit mode if another session is opened
  useEffect(() => {
    setDraft(null)
  }, [id])

  if (!saved || !exercises)
    return (
      <>
        <Header title={saved?.dayName ?? ''} backBtn />
        <Page><Skeleton heights={[130, 130, 110, 110]} /></Page>
      </>
    )
  if (draft) return <Editor draft={draft} setDraft={setDraft} exercises={exercises} onCancel={() => setDraft(null)} />

  const s = saved
  return (
    <>
      <Header title={s.dayName ?? 'Тренировка'} backBtn right={<Button variant="ghost" onClick={() => setDraft(structuredClone(s))}>Изменить</Button>} />
      <Page>
        <Card>
          <p className="text-sm text-muted">{fmtDate(s.startedAt)}{s.programName ? ` · ${s.programName}` : ''}</p>
          <div className="mt-3 flex justify-between gap-2 text-xs text-muted">
            <p><Rolling intro text={tons(sessionVolume(s))} className="block text-2xl font-bold tracking-tight text-fg" />тоннаж</p>
            <p><Rolling intro text={String(sessionSetCount(s))} className="block text-2xl font-bold tracking-tight text-fg" />подходов</p>
            {s.finishedAt && <p><Rolling intro text={fmtDuration(s.finishedAt - s.startedAt)} className="block text-2xl font-bold tracking-tight text-fg" />время</p>}
          </div>
          {s.notes && <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-card2 px-3 py-2 text-sm"><MentionText text={s.notes} /></p>}
        </Card>
        <PublishCard session={s} />
        {prs.length > 0 && (
          <Card className="hero">
            <p className="mb-2 flex items-center gap-2 text-lg font-bold tracking-tight"><TrophyIcon className="text-accent" />Рекорды: {prs.length}</p>
            {prs.map((p, i) => (
              <p key={i} className="py-0.5 text-sm">
                {exercises.get(p.exerciseId)?.name}: {PR_LABEL[p.kind]} {p.kind === 'reps' ? `${kg(p.weight)}×${p.reps}` : kg(p.value)} (было {kg(p.previous)})
              </p>
            ))}
          </Card>
        )}
        {s.exercises.map((e) => (
          <Card key={e.uid} onClick={() => go(`/stats/exercise/${e.exerciseId}`)}>
            <p className="mb-1 text-lg font-bold tracking-tight">{exercises.get(e.exerciseId)?.name ?? '?'}</p>
            {e.sets.map((st, i) => (
              <p key={i} className="flex justify-between py-0.5 tabular-nums">
                <span>
                  {st.type === 'warmup' ? 'Р' : st.type === 'drop' ? 'Д' : i + 1}. {kg(st.weight)} кг × {st.reps}
                  {st.rpe ? ` @${st.rpe}` : ''}
                </span>
                <span className="text-sm text-muted">1ПМ {kg(epley1RM(st.weight, st.reps))}</span>
              </p>
            ))}
          </Card>
        ))}
        <Button
          variant="danger"
          className="w-full"
          onClick={async () => {
            if (!(await confirmDialog('Удалить тренировку?', { text: isPublished(s) ? 'Она будет удалена из истории и статистики. Публикация в ленте останется, её можно удалить отдельно.' : 'Она будет удалена из истории и статистики.', ok: 'Удалить', danger: true }))) return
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
              <p className="text-lg font-bold tracking-tight">{exercises.get(ex.exerciseId)?.name ?? '?'}</p>
              <button
                className="h-11 shrink-0 rounded-full bg-danger/12 px-4 text-sm font-semibold text-danger"
                onClick={async () => {
                  if (await confirmDialog('Убрать упражнение из тренировки?', { ok: 'Убрать', danger: true })) setDraft({ ...draft, exercises: draft.exercises.filter((e) => e.uid !== ex.uid) })
                }}
              >
                Убрать
              </button>
            </div>
            <div className="grid grid-cols-[2.25rem_1.3fr_1fr_3rem_2.5rem] items-center gap-1.5 text-center text-xs text-muted">
              <span>№</span><span>кг</span><span>повт</span><span>RPE</span><span />
            </div>
            {ex.sets.map((st, i) => (
              <div key={i} className="mt-1.5 grid grid-cols-[2.25rem_1.3fr_1fr_3rem_2.5rem] items-center gap-1.5">
                <button
                  className={`h-12 rounded-xl text-base font-bold ${st.type === 'warmup' ? 'bg-warn/12 text-warn' : st.type === 'drop' ? 'bg-drop/12 text-drop' : 'text-muted'}`}
                  onClick={() => updateSet(ex.uid, i, { type: NEXT_TYPE[st.type] })}
                  title="Тип подхода: обычный / разминка / дроп"
                >
                  {TYPE_LABEL[st.type] || ex.sets.slice(0, i + 1).filter((x) => x.type === 'normal').length}
                </button>
                <NumField big value={st.weight} onChange={(v) => updateSet(ex.uid, i, { weight: v ?? 0 })} />
                <NumField big value={st.reps} step="int" onChange={(v) => updateSet(ex.uid, i, { reps: v ?? 0 })} />
                <NumField value={st.rpe ?? null} allowEmpty onChange={(v) => updateSet(ex.uid, i, { rpe: v })} placeholder="—" className="text-muted" />
                <IconButton label="Удалить подход" className="h-12 w-10 text-danger" onClick={() => updateEx(ex.uid, (e) => ({ ...e, sets: e.sets.filter((_, k) => k !== i) }))}>
                  <CloseIcon size={20} />
                </IconButton>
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
          className={`${areaCls} bg-card! shadow-soft`}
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
