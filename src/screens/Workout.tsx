import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { buildSessionExercise, discardWorkout, finishWorkout, getActiveSession, saveSession } from '../db/workout'
import type { Exercise, Session, SessionExercise, SetEntry, SetType } from '../db/types'
import { MUSCLE_LABELS } from '../db/types'
import { Button, Card, Empty, Field, Header, IconButton, NumField, Page, Rolling, Sheet, Skeleton, Toggle, areaCls, inputCls, kg, tons } from '../components/ui'
import { confirmDialog } from '../components/dialog'
import { BoltIcon, CheckIcon, DumbbellIcon, MinusIcon, MoreIcon, NoteIcon, PlateIcon } from '../components/icons'
import { haptic, reducedMotion } from '../lib/motion'
import { sessionVolume } from '../lib/stats'
import { ExercisePicker } from '../components/ExercisePicker'
import { PlateCalc } from '../components/PlateCalc'
import { startTimer, stopTimer, unlockAudio } from '../lib/timer'
import { roundToStep } from '../lib/progression'
import { fromInputValue, toInputValue } from '../lib/datetime'
import { autoPublish } from '../cloud/publish'
import { sendTraining } from '../cloud/training'
import { backupSoon } from '../cloud/backup'
import { go } from '../router'

const TYPE_LABEL: Record<SetType, string> = { normal: '', warmup: 'Р', drop: 'Д' }
const NEXT_TYPE: Record<SetType, SetType> = { normal: 'warmup', warmup: 'drop', drop: 'normal' }
const SUPERSET_COLORS = [
  { ring: 'ring-series-1/60', dot: 'bg-series-1' },
  { ring: 'ring-series-5/60', dot: 'bg-series-5' },
  { ring: 'ring-series-3/60', dot: 'bg-series-3' },
  { ring: 'ring-series-4/60', dot: 'bg-series-4' },
]
const SET_GRID = 'grid grid-cols-[2.25rem_1.3fr_1fr_3rem_3.5rem] items-center gap-1.5'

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

  if (session === undefined)
    return (
      <>
        <Header title="Тренировка" />
        <Page><Skeleton heights={[96, 320, 320]} /></Page>
      </>
    )
  if (session === null)
    return (
      <>
        <Header title="Тренировка" backBtn />
        <Page>
          <Empty icon={<DumbbellIcon size={30} />} title="Нет активной тренировки">Начни её с главного экрана.</Empty>
          <Button variant="primary" className="w-full" onClick={() => go('/')}>На главную</Button>
        </Page>
      </>
    )
  return <ActiveWorkout session={session} setSession={setSession as (f: (s: Session) => Session) => void} />
}

function ActiveWorkout({ session, setSession }: { session: Session; setSession: (f: (s: Session) => Session) => void }) {
  const settings = useSettings()
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [])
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
    const step = exercises?.get(ex.exerciseId)?.weightStep ?? 2.5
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
    if (!doneSets && !(await confirmDialog('Завершить без подходов?', { text: 'Ни одного отмеченного подхода.', ok: 'Завершить' }))) return
    stopTimer()
    await finishWorkout(session)
    // must never get in the way of a finished workout
    void autoPublish(session.id!).catch(() => undefined)
    void sendTraining().catch(() => undefined)
    void backupSoon().catch(() => undefined)
    go(`/history/${session.id}`)
  }

  const discard = async () => {
    if (!(await confirmDialog('Удалить тренировку?', { text: 'Она не сохранится в истории.', ok: 'Удалить', danger: true }))) return
    stopTimer()
    await discardWorkout(session.id!)
    go('/')
  }

  const allSets = session.exercises.flatMap((e) => e.sets)
  const doneCount = allSets.filter((s) => s.done).length

  if (!exercises)
    return (
      <>
        <Header title={session.dayName ?? 'Тренировка'} />
        <Page><Skeleton heights={[96, 320, 320]} /></Page>
      </>
    )

  return (
    <>
      <Header
        title={session.dayName ?? 'Тренировка'}
        right={
          <>
            <span className="flex h-9 items-center gap-2 rounded-full bg-card px-3 font-semibold tabular-nums">
              <span className="h-2 w-2 rounded-full bg-accent" />
              {elapsed}
            </span>
            <IconButton label="Меню" onClick={() => setMenu(true)}><MoreIcon /></IconButton>
          </>
        }
      />
      <Page flip={session.exercises.map((e) => `${e.uid}:${e.sets.length}`).join()}>
        <Card>
          {session.programName && <p className="mb-1 text-sm text-muted">{session.programName}</p>}
          <div className="flex items-end justify-between gap-3">
            <p>
              <Rolling text={String(doneCount)} className="text-3xl font-bold tracking-tight" />
              <span className="text-muted"> из {allSets.length} подходов</span>
            </p>
            <p className="text-right">
              <Rolling text={tons(sessionVolume(session))} className="text-xl font-semibold" />
            </p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-card2">
            <div className="t-spring h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${allSets.length ? doneCount / allSets.length : 0})` }} />
          </div>
        </Card>

        {session.exercises.map((ex, exIdx) => {
          const info = exercises.get(ex.exerciseId)
          const group = ex.superset ? SUPERSET_COLORS[(ex.superset.charCodeAt(0) - 65) % SUPERSET_COLORS.length] : null
          return (
            <Card key={ex.uid} flip={ex.uid} className={group ? `ring-2 ${group.ring}` : ''}>
              <div className="mb-2 flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  {group && (
                    <div className="mb-0.5 flex items-center gap-1.5 text-sm font-semibold text-muted">
                      <span className={`h-2.5 w-2.5 rounded-full ${group.dot}`} />
                      Суперсет {ex.superset}
                    </div>
                  )}
                  <button className="text-left text-xl leading-snug font-bold tracking-tight" onClick={() => info && go(`/stats/exercise/${info.id}`)}>
                    {info?.name ?? 'Упражнение удалено'}
                  </button>
                </div>
                <ExerciseMenu
                  onUp={exIdx > 0 ? () => move(ex.uid, -1) : undefined}
                  onDown={exIdx < session.exercises.length - 1 ? () => move(ex.uid, 1) : undefined}
                  onRemove={async () => {
                    if (await confirmDialog('Убрать упражнение из тренировки?', { ok: 'Убрать', danger: true })) setSession((s) => ({ ...s, exercises: s.exercises.filter((e) => e.uid !== ex.uid) }))
                  }}
                  onPlates={info?.equipment === 'barbell' ? () => setPlates(ex.sets.find((s) => !s.done)?.weight ?? ex.sets[0]?.weight ?? 60) : undefined}
                />
              </div>
              <p className="-mt-2 mb-3 text-sm text-muted">
                {info ? `${MUSCLE_LABELS[info.muscle]} · ` : ''}{ex.repMin}–{ex.repMax} повт · отдых {ex.restSec}с
              </p>
              {info?.notes && (
                <p className="mb-2 flex gap-2 rounded-2xl bg-warn/12 px-3 py-2 text-sm text-warn"><NoteIcon size={18} className="mt-px shrink-0" />{info.notes}</p>
              )}
              {ex.hint && <p className="mb-2 flex gap-2 rounded-2xl bg-accent/12 px-3 py-2 text-sm text-accent"><BoltIcon size={18} className="mt-px shrink-0" />{ex.hint}</p>}

              <div className={`${SET_GRID} text-center text-xs font-medium text-muted`}>
                <span>№</span>
                <span>кг</span>
                <span>повт</span>
                <span>RPE</span>
                <span />
              </div>
              {ex.sets.map((st, i) => {
                const prev = ex.prev?.[i]
                const workIdx = ex.sets.slice(0, i + 1).filter((x) => x.type === 'normal').length
                const flat = st.done ? 'bg-transparent!' : ''
                return (
                  <div key={i} className={`rise relative mt-1 -mx-1.5 px-1.5 py-1 ${SET_GRID}`}>
                    <span className={`t-spring absolute inset-0 origin-right rounded-2xl bg-ok/12 ${st.done ? '' : 'scale-x-50 opacity-0'}`} />
                    <button
                      className={`relative h-12 rounded-xl text-base font-bold ${st.type === 'warmup' ? 'bg-warn/12 text-warn' : st.type === 'drop' ? 'bg-drop/12 text-drop' : 'text-muted'}`}
                      onClick={() => updateSet(ex.uid, i, { type: NEXT_TYPE[st.type] })}
                      title="Тип подхода: обычный / разминка / дроп"
                    >
                      {TYPE_LABEL[st.type] || workIdx}
                    </button>
                    <NumField big value={st.weight} onChange={(v) => updateSet(ex.uid, i, { weight: v ?? 0 })} placeholder={prev ? kg(prev.weight) : '0'} className={`relative ${flat}`} />
                    <NumField big value={st.reps} step="int" onChange={(v) => updateSet(ex.uid, i, { reps: v ?? 0 })} placeholder={prev ? String(prev.reps) : '0'} className={`relative ${flat}`} />
                    <NumField value={st.rpe ?? null} allowEmpty onChange={(v) => updateSet(ex.uid, i, { rpe: v })} placeholder="—" className={`relative text-muted ${flat}`} />
                    <SetCheck done={st.done} onClick={() => toggleDone(ex, i)} />
                  </div>
                )
              })}
              {!!ex.prev?.length && (
                <p className="mt-2 text-sm text-muted">Прошлый раз: {ex.prev.map((p) => `${kg(p.weight)}×${p.reps}`).join(', ')}</p>
              )}
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" onClick={() => addSet(ex)}>+ Подход</Button>
                <Button className="flex-1" onClick={() => addSet(ex, 'drop')}>+ Дроп</Button>
                {ex.sets.length > 0 && (
                  <IconButton label="Удалить последний подход" className="h-12 w-12 text-muted" onClick={() => updateEx(ex.uid, (e) => ({ ...e, sets: e.sets.slice(0, -1) }))}>
                    <MinusIcon />
                  </IconButton>
                )}
              </div>
            </Card>
          )
        })}

        {!session.exercises.length && (
          <Empty icon={<DumbbellIcon size={30} />} title="Пока без упражнений">Добавь первое, и вес с прошлого раза подставится сам.</Empty>
        )}
        <Button variant={session.exercises.length ? 'secondary' : 'primary'} className="w-full" onClick={() => setPicker(true)}>+ Добавить упражнение</Button>
        <textarea
          className={`${areaCls} bg-card! shadow-soft`}
          placeholder="Заметка к тренировке"
          value={session.notes}
          onChange={(e) => {
            const notes = e.target.value
            setSession((s) => ({ ...s, notes }))
          }}
        />
        <Button variant="primary" className="min-h-14 w-full text-lg" onClick={finish}>Завершить тренировку</Button>
      </Page>

      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={addExercise} />
      {plates != null && <PlateCalc open onClose={() => setPlates(null)} initial={plates} />}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Тренировка">
        {settings.restTimerEnabled ? (
          <Toggle label="Таймер отдыха в этой тренировке" checked={!session.timerOff} onChange={(v) => setSession((s) => ({ ...s, timerOff: !v }))} />
        ) : (
          <p className="text-sm text-muted">Таймер отдыха выключен в Настройках.</p>
        )}
        <Field label="Время начала (если забыл включить вовремя)">
          <input
            type="datetime-local"
            className={inputCls}
            value={toInputValue(session.startedAt)}
            max={toInputValue(Date.now())}
            onChange={(e) => {
              const ts = fromInputValue(e.target.value)
              if (!Number.isNaN(ts) && ts <= Date.now()) setSession((x) => ({ ...x, startedAt: ts }))
            }}
          />
        </Field>
        <p className="text-sm text-muted">Тап по номеру подхода меняет тип: обычный → Р (разминка) → Д (дроп).</p>
        <Button variant="primary" className="w-full" onClick={finish}>Завершить</Button>
        <Button variant="danger" className="w-full" onClick={discard}>Удалить тренировку</Button>
      </Sheet>
    </>
  )
}

/** Big check button: the green fill pops, the tick draws itself, a soft ring flies out. */
function SetCheck({ done, onClick }: { done: boolean; onClick: () => void }) {
  const ring = useRef<HTMLSpanElement>(null)
  return (
    <button
      aria-label="Подход выполнен"
      aria-pressed={done}
      className="relative h-12 rounded-xl bg-card2 text-muted"
      onClick={() => {
        if (!done) {
          haptic(12)
          if (!reducedMotion()) ring.current?.animate?.([{ opacity: 0.55, transform: 'scale(0.8)' }, { opacity: 0, transform: 'scale(1.7)' }], { duration: 520, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' })
        }
        onClick()
      }}
    >
      <span ref={ring} className="absolute inset-0 rounded-2xl bg-ok opacity-0" />
      <CheckIcon size={26} className={`absolute inset-0 m-auto ${done ? 'opacity-0' : 'opacity-60'}`} />
      <span className={`t-pop absolute inset-0 rounded-xl bg-ok ${done ? '' : 'scale-50 opacity-0'}`} />
      {/* window and tick move in opposite directions: the tick stays put and is revealed left to right */}
      <span className={`absolute inset-0 overflow-hidden text-on-ok ${done ? 't-draw' : '-translate-x-full'}`}>
        <span className={`absolute inset-0 flex items-center justify-center ${done ? 't-draw' : 'translate-x-full'}`}>
          <CheckIcon size={28} strokeWidth={3} />
        </span>
      </span>
    </button>
  )
}

function ExerciseMenu({ onUp, onDown, onRemove, onPlates }: { onUp?: () => void; onDown?: () => void; onRemove: () => void; onPlates?: () => void }) {
  const [open, setOpen] = useState(false)
  const item = (label: string, f?: () => void, danger?: boolean) =>
    f && (
      <Button
        variant={danger ? 'danger' : 'secondary'}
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
        <button className="flex h-11 items-center gap-1.5 rounded-full bg-card2 px-3 text-sm font-semibold" onClick={onPlates}>
          <PlateIcon size={18} /> Блины
        </button>
      )}
      <IconButton label="Действия" className="-mr-1 text-muted" onClick={() => setOpen(true)}><MoreIcon /></IconButton>
      <Sheet open={open} onClose={() => setOpen(false)} title="Упражнение">
        {item('↑ Выше', onUp)}
        {item('↓ Ниже', onDown)}
        {item('Убрать из тренировки', onRemove, true)}
      </Sheet>
    </>
  )
}
