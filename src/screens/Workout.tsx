import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { buildSessionExercise, discardWorkout, finishWorkout, getActiveSession, saveSession } from '../db/workout'
import type { Exercise, Session, SessionExercise, SetEntry, SetType } from '../db/types'
import { MUSCLE_LABELS } from '../db/types'
import { Button, Card, Header, NumField, Page, Sheet, Toggle, kg } from '../components/ui'
import { ExercisePicker } from '../components/ExercisePicker'
import { PlateCalc } from '../components/PlateCalc'
import { startTimer, stopTimer, unlockAudio } from '../lib/timer'
import { roundToStep } from '../lib/progression'
import { fromInputValue, toInputValue } from '../lib/datetime'
import { go } from '../router'

const TYPE_LABEL: Record<SetType, string> = { normal: '', warmup: 'Р', drop: 'Д' }
const NEXT_TYPE: Record<SetType, SetType> = { normal: 'warmup', warmup: 'drop', drop: 'normal' }
const SUPERSET_COLORS = ['border-sky-400', 'border-fuchsia-400', 'border-emerald-400', 'border-yellow-400']

function useElapsed(from: number) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const s = Math.max(0, Math.floor((now - from) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function WorkoutScreen() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const loaded = useRef(false)
  useEffect(() => {
    getActiveSession().then((s) => {
      setSession(s ?? null)
      loaded.current = true
    })
  }, [])
  // persist every change: the workout survives closing the app
  useEffect(() => {
    if (loaded.current && session) void saveSession(session)
  }, [session])

  if (session === undefined) return null
  if (session === null)
    return (
      <>
        <Header title="Тренировка" backBtn />
        <Page>
          <Card>Нет активной тренировки.</Card>
          <Button variant="primary" className="w-full" onClick={() => go('/')}>На главную</Button>
        </Page>
      </>
    )
  return <ActiveWorkout session={session} setSession={setSession as (f: (s: Session) => Session) => void} />
}

function ActiveWorkout({ session, setSession }: { session: Session; setSession: (f: (s: Session) => Session) => void }) {
  const settings = useSettings()
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [], new Map<number, Exercise>())
  const elapsed = useElapsed(session.startedAt)
  const [picker, setPicker] = useState(false)
  const [menu, setMenu] = useState(false)
  const [plates, setPlates] = useState<number | null>(null)
  const timerOn = settings.restTimerEnabled && !session.timerOff

  const updateEx = (uid: string, f: (e: SessionExercise) => SessionExercise) =>
    setSession((s) => ({ ...s, exercises: s.exercises.map((e) => (e.uid === uid ? f(e) : e)) }))

  const updateSet = (uid: string, i: number, patch: Partial<SetEntry>) =>
    updateEx(uid, (e) => ({ ...e, sets: e.sets.map((st, k) => (k === i ? { ...st, ...patch } : st)) }))

  const toggleDone = (ex: SessionExercise, i: number) => {
    unlockAudio()
    const done = !ex.sets[i].done
    updateSet(ex.uid, i, { done })
    if (!done || !timerOn) return
    const nextSet = ex.sets[i + 1]
    if (nextSet?.type === 'drop') return // drop set goes right away
    // in a superset rest only after the last exercise of the group
    if (ex.superset) {
      const group = session.exercises.filter((e) => e.superset === ex.superset)
      if (group[group.length - 1]?.uid !== ex.uid) return
    }
    startTimer(ex.restSec)
  }

  const addSet = (ex: SessionExercise, type: SetType = 'normal') => {
    const last = [...ex.sets].reverse().find((s) => s.type !== 'warmup') ?? ex.sets[ex.sets.length - 1]
    const step = exercises.get(ex.exerciseId)?.weightStep ?? 2.5
    const weight = last ? (type === 'drop' ? roundToStep(last.weight * 0.8, step) : last.weight) : 0
    updateEx(ex.uid, (e) => ({ ...e, sets: [...e.sets, { weight, reps: last?.reps ?? e.repMin, type, done: false, rpe: null }] }))
  }

  const addExercise = async (ex: Exercise) => {
    const se = await buildSessionExercise(ex)
    setSession((s) => ({ ...s, exercises: [...s.exercises, se] }))
  }

  const move = (uid: string, dir: -1 | 1) =>
    setSession((s) => {
      const arr = [...s.exercises]
      const i = arr.findIndex((e) => e.uid === uid)
      const j = i + dir
      if (j < 0 || j >= arr.length) return s
      ;[arr[i], arr[j]] = [arr[j], arr[i]]
      return { ...s, exercises: arr }
    })

  const finish = async () => {
    const doneSets = session.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)
    if (!doneSets && !confirm('Ни одного отмеченного подхода. Всё равно завершить?')) return
    stopTimer()
    await finishWorkout(session)
    go(`/history/${session.id}`)
  }

  const discard = async () => {
    if (!confirm('Удалить эту тренировку без сохранения?')) return
    stopTimer()
    await discardWorkout(session.id!)
    go('/')
  }

  const supersetColor = (letter?: string) => (letter ? SUPERSET_COLORS[(letter.charCodeAt(0) - 65) % SUPERSET_COLORS.length] : '')

  return (
    <>
      <Header
        title={session.dayName ?? 'Тренировка'}
        right={
          <>
            <span className="font-mono text-muted tabular-nums">{elapsed}</span>
            <button className="h-12 w-12 rounded-full text-xl active:bg-card2" onClick={() => setMenu(true)} aria-label="Меню">⋯</button>
          </>
        }
      />
      <Page>
        {session.programName && <p className="text-sm text-muted">{session.programName}</p>}
        {session.exercises.map((ex, exIdx) => {
          const info = exercises.get(ex.exerciseId)
          return (
            <Card key={ex.uid} className={ex.superset ? `border-l-4 ${supersetColor(ex.superset)}` : ''}>
              <div className="mb-2 flex items-start gap-2">
                <div className="flex-1">
                  {ex.superset && <div className="text-xs font-semibold text-muted">Суперсет {ex.superset}</div>}
                  <button className="text-left text-lg font-semibold" onClick={() => info && go(`/stats/exercise/${info.id}`)}>
                    {info?.name ?? 'Упражнение удалено'}
                  </button>
                  <div className="text-sm text-muted">
                    {info ? MUSCLE_LABELS[info.muscle] : ''} · {ex.repMin}–{ex.repMax} повт · отдых {ex.restSec}с
                  </div>
                </div>
                <ExerciseMenu
                  onUp={exIdx > 0 ? () => move(ex.uid, -1) : undefined}
                  onDown={exIdx < session.exercises.length - 1 ? () => move(ex.uid, 1) : undefined}
                  onRemove={() => confirm('Убрать упражнение из тренировки?') && setSession((s) => ({ ...s, exercises: s.exercises.filter((e) => e.uid !== ex.uid) }))}
                  onPlates={info?.equipment === 'barbell' ? () => setPlates(ex.sets.find((s) => !s.done)?.weight ?? ex.sets[0]?.weight ?? 60) : undefined}
                />
              </div>
              {info?.notes && <p className="mb-2 rounded-lg bg-yellow-500/10 px-3 py-2 text-sm text-yellow-200">📝 {info.notes}</p>}
              {ex.hint && <p className="mb-2 text-sm text-accent">{ex.hint}</p>}

              <div className="grid grid-cols-[2rem_1fr_1fr_1fr_3rem] items-center gap-1.5 text-center text-xs text-muted">
                <span>#</span>
                <span>кг</span>
                <span>повт</span>
                <span>RPE</span>
                <span>✓</span>
              </div>
              {ex.sets.map((st, i) => {
                const prev = ex.prev?.[i]
                const workIdx = ex.sets.slice(0, i + 1).filter((x) => x.type === 'normal').length
                return (
                  <div key={i} className={`mt-1.5 grid grid-cols-[2rem_1fr_1fr_1fr_3rem] items-center gap-1.5 rounded-lg ${st.done ? 'bg-ok/10' : ''}`}>
                    <button
                      className={`h-12 rounded-lg text-sm font-bold ${st.type === 'warmup' ? 'text-yellow-400' : st.type === 'drop' ? 'text-fuchsia-400' : 'text-muted'}`}
                      onClick={() => updateSet(ex.uid, i, { type: NEXT_TYPE[st.type] })}
                      title="Тип подхода: обычный / разминка / дроп"
                    >
                      {TYPE_LABEL[st.type] || workIdx}
                    </button>
                    <NumField value={st.weight} onChange={(v) => updateSet(ex.uid, i, { weight: v ?? 0 })} placeholder={prev ? kg(prev.weight) : '0'} />
                    <NumField value={st.reps} step="int" onChange={(v) => updateSet(ex.uid, i, { reps: v ?? 0 })} placeholder={prev ? String(prev.reps) : '0'} />
                    <NumField value={st.rpe ?? null} allowEmpty onChange={(v) => updateSet(ex.uid, i, { rpe: v })} placeholder="—" className="text-muted" />
                    <button
                      onClick={() => toggleDone(ex, i)}
                      className={`h-12 rounded-lg text-xl font-bold ${st.done ? 'bg-ok text-black' : 'bg-card2 text-muted'}`}
                      aria-label="Подход выполнен"
                    >
                      ✓
                    </button>
                  </div>
                )
              })}
              {!!ex.prev?.length && (
                <p className="mt-2 text-xs text-muted">Прошлый раз: {ex.prev.map((p) => `${kg(p.weight)}×${p.reps}`).join(', ')}</p>
              )}
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" onClick={() => addSet(ex)}>+ Подход</Button>
                <Button className="flex-1" onClick={() => addSet(ex, 'drop')}>+ Дроп</Button>
                {ex.sets.length > 0 && (
                  <Button variant="ghost" onClick={() => updateEx(ex.uid, (e) => ({ ...e, sets: e.sets.slice(0, -1) }))} aria-label="Удалить последний подход">
                    −
                  </Button>
                )}
              </div>
            </Card>
          )
        })}

        <Button className="w-full" onClick={() => setPicker(true)}>+ Добавить упражнение</Button>
        <textarea
          className="min-h-24 w-full rounded-xl bg-card p-3 outline-none focus:ring-2 focus:ring-accent"
          placeholder="Заметка к тренировке"
          value={session.notes}
          onChange={(e) => {
            const notes = e.target.value
            setSession((s) => ({ ...s, notes }))
          }}
        />
        <Button variant="primary" className="w-full" onClick={finish}>Завершить тренировку</Button>
      </Page>

      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={addExercise} />
      {plates != null && <PlateCalc open onClose={() => setPlates(null)} initial={plates} />}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Тренировка">
        {settings.restTimerEnabled ? (
          <Toggle label="Таймер отдыха в этой тренировке" checked={!session.timerOff} onChange={(v) => setSession((s) => ({ ...s, timerOff: !v }))} />
        ) : (
          <p className="text-sm text-muted">Таймер отдыха выключен в Настройках.</p>
        )}
        <label className="block space-y-1">
          <span className="text-sm text-muted">Время начала (если забыл включить вовремя)</span>
          <input
            type="datetime-local"
            className="h-12 w-full rounded-lg bg-card2 px-3 text-base outline-none focus:ring-2 focus:ring-accent"
            value={toInputValue(session.startedAt)}
            max={toInputValue(Date.now())}
            onChange={(e) => {
              const ts = fromInputValue(e.target.value)
              if (!Number.isNaN(ts) && ts <= Date.now()) setSession((x) => ({ ...x, startedAt: ts }))
            }}
          />
        </label>
        <p className="text-sm text-muted">Тап по номеру подхода меняет тип: обычный → Р (разминка) → Д (дроп).</p>
        <Button variant="primary" className="w-full" onClick={finish}>Завершить</Button>
        <Button variant="danger" className="w-full" onClick={discard}>Удалить тренировку</Button>
      </Sheet>
    </>
  )
}

function ExerciseMenu({ onUp, onDown, onRemove, onPlates }: { onUp?: () => void; onDown?: () => void; onRemove: () => void; onPlates?: () => void }) {
  const [open, setOpen] = useState(false)
  const item = (label: string, f?: () => void) =>
    f && (
      <Button
        className="w-full"
        onClick={() => {
          setOpen(false)
          f()
        }}
      >
        {label}
      </Button>
    )
  return (
    <>
      {onPlates && (
        <button className="h-11 rounded-lg bg-card2 px-3 text-sm" onClick={onPlates}>
          Блины
        </button>
      )}
      <button className="h-11 w-11 rounded-full text-xl text-muted active:bg-card2" onClick={() => setOpen(true)} aria-label="Действия">⋯</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Упражнение">
        {item('↑ Выше', onUp)}
        {item('↓ Ниже', onDown)}
        {item('Убрать из тренировки', onRemove)}
      </Sheet>
    </>
  )
}
