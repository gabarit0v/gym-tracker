import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { beginFinishing, buildSessionExercise, discardWorkout, getActiveSession, saveSession } from '../db/workout'
import type { Exercise, Session, SessionExercise, SetEntry, SetType } from '../db/types'
import { MUSCLE_LABELS } from '../db/types'
import { Button, Card, Empty, Field, Header, IconButton, NumField, Page, Rolling, Sheet, Skeleton, Toggle, areaCls, inputCls, kg, tons } from '../components/ui'
import { confirmDialog } from '../components/dialog'
import { CheckIcon, DumbbellIcon, LinkIcon, MinusIcon, MoreIcon, NoteIcon, OrderIcon, PlateIcon, ReplaceIcon, TrashIcon, UnlinkIcon } from '../components/icons'
import { haptic, reducedMotion } from '../lib/motion'
import { sessionVolume } from '../lib/stats'
import { ExercisePicker } from '../components/ExercisePicker'
import { PlateCalc } from '../components/PlateCalc'
import { startTimer, stopTimer, unlockAudio } from '../lib/timer'
import { join, leave, placeInSet, removeOne } from '../lib/supersets'
import { ActionList, SupersetSheet } from '../components/ExerciseActions'
import { AdviceNote, useAiTips } from '../components/AdviceNote'
import { ReorderSheet } from '../components/ReorderSheet'
import { SetBar, SetPill, blockClass } from '../components/superset'
import { roundToStep } from '../lib/progression'
import { fromInputValue, toInputValue } from '../lib/datetime'
import { go } from '../router'

const TYPE_LABEL: Record<SetType, string> = { normal: '', warmup: 'Р', drop: 'Д' }
const NEXT_TYPE: Record<SetType, SetType> = { normal: 'warmup', warmup: 'drop', drop: 'normal' }
const SET_GRID = 'grid grid-cols-[2.25rem_1.3fr_1fr_3rem_3.5rem] items-center gap-1.5'

/** Its own component: only these digits are drawn again every second, not the whole workout */
function Elapsed({ from }: { from: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const s = Math.max(0, Math.floor((now - from) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return <>{`${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`}</>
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
  // Every change is kept: the workout survives closing the app. Only while a number or a note is being typed does
  // writing wait for a short pause: each write also wakes up the rest of the app, on every digit that is too much.
  const unsaved = useRef<Session | null>(null)
  const flush = useCallback(async () => {
    const s = unsaved.current
    unsaved.current = null
    if (s && loaded.current) await saveSession(s)
  }, [])
  const first = useRef(true)
  useEffect(() => {
    if (!loaded.current || !session) return
    if (first.current) return void (first.current = false) // just read from there
    unsaved.current = session
    if (!document.activeElement?.matches('input, textarea')) return void flush()
    const t = setTimeout(flush, 300)
    return () => clearTimeout(t)
  }, [session, flush])
  // hiding the app or leaving the screen does not wait
  useEffect(() => {
    const now = () => void flush()
    document.addEventListener('visibilitychange', now)
    window.addEventListener('pagehide', now)
    return () => {
      document.removeEventListener('visibilitychange', now)
      window.removeEventListener('pagehide', now)
      now()
    }
  }, [flush])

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
          <Empty icon={<DumbbellIcon size={30} />} title="Нет активной тренировки">Начните тренировку с главного экрана.</Empty>
          <Button variant="primary" className="w-full" onClick={() => go('/')}>На главную</Button>
        </Page>
      </>
    )
  return (
    <ActiveWorkout
      session={session}
      setSession={(f) => setSession((s) => (s && loaded.current ? f(s) : s))}
      flush={flush}
      onDiscard={() => (loaded.current = false)} // nothing may be written after that
    />
  )
}

function ActiveWorkout({ session, setSession, flush, onDiscard }: { session: Session; setSession: (f: (s: Session) => Session) => void; /** writes the latest changes now */ flush: () => Promise<void>; onDiscard: () => void }) {
  const settings = useSettings()
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [])
  const [picker, setPicker] = useState(false)
  const [menu, setMenu] = useState(false)
  // the menu of one exercise and what opens from it
  const [act, setAct] = useState<{ kind: 'menu' | 'superset' | 'replace' | 'order'; uid: string } | null>(null)
  const [plates, setPlates] = useState<number | null>(null)
  useAiTips(session, setSession)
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

  const setList = (f: (l: SessionExercise[]) => SessionExercise[]) => setSession((s) => ({ ...s, exercises: f(s.exercises) }))
  const nameOf = (e: SessionExercise) => exercises?.get(e.exerciseId)?.name ?? 'Упражнение удалено'
  const doneIn = (e: SessionExercise) => e.sets.filter((x) => x.done).length

  /** Takes the same place, superset and number of sets; weights come from the history of the new exercise */
  const replace = async (old: SessionExercise, ex: Exercise) => {
    if (ex.id === old.exerciseId) return
    if (doneIn(old) && !(await confirmDialog('Заменить упражнение?', { text: `Выполненные подходы упражнения «${nameOf(old)}» не сохранятся.`, ok: 'Заменить', danger: true }))) return
    const fresh = await buildSessionExercise(ex, { sets: old.sets.filter((x) => x.type === 'normal').length || undefined, dropset: old.dropset })
    setList((l) => l.map((e) => (e.uid === old.uid ? { ...fresh, uid: old.uid, superset: e.superset } : e)))
  }

  const remove = async (uid: string) => {
    const e = session.exercises.find((x) => x.uid === uid)
    if (!e) return
    if (doneIn(e) && !(await confirmDialog('Удалить упражнение?', { text: `Выполненные подходы упражнения «${nameOf(e)}» не сохранятся.`, ok: 'Удалить', danger: true }))) return
    setList((l) => removeOne(l, uid))
  }

  const finish = async () => {
    const doneSets = session.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)
    if (!doneSets && !(await confirmDialog('Завершить тренировку?', { text: 'Выполненных подходов нет.', ok: 'Завершить' }))) return
    stopTimer()
    await flush()
    await beginFinishing(session.id!)
    go('/workout/save') // the workout stays active until it is saved there, "back" returns to it
  }

  const discard = async () => {
    if (!(await confirmDialog('Удалить тренировку?', { text: 'Она не сохранится в истории.', ok: 'Удалить', danger: true }))) return
    onDiscard()
    stopTimer()
    await discardWorkout(session.id!)
    go('/')
  }

  // the cards get functions that never change but always call the latest ones
  const latest = useRef({ updateSet, toggleDone, addSet, updateEx })
  latest.current = { updateSet, toggleDone, addSet, updateEx }
  const [on] = useState<CardActions>(() => ({
    set: (uid, i, patch) => latest.current.updateSet(uid, i, patch),
    done: (ex, i) => latest.current.toggleDone(ex, i),
    add: (ex, type) => latest.current.addSet(ex, type),
    removeLast: (uid) => latest.current.updateEx(uid, (e) => ({ ...e, sets: e.sets.slice(0, -1) })),
    menu: (uid) => setAct({ kind: 'menu', uid }),
    plates: setPlates,
  }))

  const allSets = session.exercises.flatMap((e) => e.sets)
  const target = act && session.exercises.find((e) => e.uid === act.uid)
  const doneCount = allSets.filter((s) => s.done).length

  if (!exercises)
    return (
      <>
        <Header title={session.dayName || 'Тренировка'} />
        <Page><Skeleton heights={[96, 320, 320]} /></Page>
      </>
    )

  return (
    <>
      <Header
        title={session.dayName || 'Тренировка'}
        right={
          <>
            <span className="flex h-9 items-center gap-2 rounded-full bg-card px-3 font-semibold tabular-nums">
              <span className="h-2 w-2 rounded-full bg-accent" />
              <Elapsed from={session.startedAt} />
            </span>
            <IconButton label="Меню" onClick={() => setMenu(true)}><MoreIcon /></IconButton>
          </>
        }
      />
      <Page flip={session.exercises.map((e) => `${e.uid}:${e.sets.length}`).join()}>
        <Card>
          {session.programName && session.programName !== session.dayName && <p className="mb-1 text-sm text-muted">{session.programName}</p>}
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

        {session.exercises.map((ex, i) => (
          <ExerciseCard key={ex.uid} ex={ex} info={exercises.get(ex.exerciseId)} place={placeInSet(session.exercises, i)} on={on} />
        ))}

        {!session.exercises.length && (
          <Empty icon={<DumbbellIcon size={30} />} title="Пока без упражнений">Добавьте первое упражнение. Вес с прошлой тренировки подставится автоматически.</Empty>
        )}
        <Button variant={session.exercises.length ? 'secondary' : 'primary'} className="w-full" onClick={() => setPicker(true)}>+ Добавить упражнение</Button>
        <textarea
          className={`${areaCls} bg-card! shadow-soft`}
          placeholder="Описание тренировки"
          value={session.notes}
          onChange={(e) => {
            const notes = e.target.value
            setSession((s) => ({ ...s, notes }))
          }}
        />
        <Button variant="primary" className="min-h-14 w-full text-lg" onClick={finish}>Завершить тренировку</Button>
      </Page>

      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={addExercise} />
      {target && act.kind === 'menu' && (
        <Sheet open onClose={() => setAct(null)} title={nameOf(target)}>
          <ActionList
            actions={[
              { icon: <OrderIcon />, label: 'Изменить порядок упражнений', onClick: () => setAct({ kind: 'order', uid: target.uid }) },
              { icon: <ReplaceIcon />, label: 'Заменить упражнение', onClick: () => setAct({ kind: 'replace', uid: target.uid }) },
              target.superset
                ? { icon: <UnlinkIcon />, label: 'Убрать из суперсета', onClick: () => { setAct(null); setList((l) => leave(l, target.uid)) } }
                : session.exercises.length > 1 && { icon: <LinkIcon />, label: 'Добавить в суперсет', onClick: () => setAct({ kind: 'superset', uid: target.uid }) },
              { icon: <TrashIcon />, label: 'Удалить упражнение', danger: true, onClick: () => { setAct(null); void remove(target.uid) } },
            ]}
          />
          <p className="px-1 text-sm text-muted">Изменения относятся к этой тренировке. Перенести их в программу можно при сохранении.</p>
        </Sheet>
      )}
      {target && act.kind === 'superset' && (
        <SupersetSheet list={session.exercises} uid={target.uid} label={nameOf} onClose={() => setAct(null)} onPick={(to) => { setAct(null); setList((l) => join(l, target.uid, to)) }} />
      )}
      {act?.kind === 'order' && (
        <ReorderSheet
          list={session.exercises}
          label={nameOf}
          sub={(e) => (doneIn(e) ? `Выполнено подходов: ${doneIn(e)} из ${e.sets.length}` : `Подходов: ${e.sets.length}`)}
          onChange={(l) => setList(() => l)}
          onRemove={(uid) => void remove(uid)}
          onClose={() => setAct(null)}
        />
      )}
      <ExercisePicker
        open={act?.kind === 'replace'}
        title="Заменить упражнение"
        muscle={target ? exercises.get(target.exerciseId)?.muscle : undefined}
        onClose={() => setAct(null)}
        onPick={(e) => target && void replace(target, e)}
      />
      {plates != null && <PlateCalc open onClose={() => setPlates(null)} initial={plates} />}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Тренировка">
        {settings.restTimerEnabled ? (
          <Toggle label="Таймер отдыха в этой тренировке" checked={!session.timerOff} onChange={(v) => setSession((s) => ({ ...s, timerOff: !v }))} />
        ) : (
          <p className="text-sm text-muted">Таймер отдыха отключён в настройках.</p>
        )}
        <Field label="Время начала">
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
        <p className="text-sm text-muted">Нажатие на номер подхода меняет его тип: обычный → Р (разминка) → Д (дроп).</p>
        <Button variant="primary" className="w-full" onClick={finish}>Завершить</Button>
        <Button variant="danger" className="w-full" onClick={discard}>Удалить тренировку</Button>
      </Sheet>
    </>
  )
}

interface CardActions {
  set: (uid: string, i: number, patch: Partial<SetEntry>) => void
  done: (ex: SessionExercise, i: number) => void
  add: (ex: SessionExercise, type?: SetType) => void
  removeLast: (uid: string) => void
  menu: (uid: string) => void
  plates: (weight: number) => void
}

/** Drawn again only when this very exercise changes: typing a weight must not redraw the whole workout */
const ExerciseCard = memo(function ExerciseCard({ ex, info, place, on }: { ex: SessionExercise; info?: Exercise; place: ReturnType<typeof placeInSet>; on: CardActions }) {
  return (
    <Card flip={ex.uid} className={blockClass(place)}>
      <SetBar place={place} />
      <div className="mb-2 flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {place && <div className="mb-1.5"><SetPill place={place} long={place.first} /></div>}
          <button className="text-left text-xl leading-snug font-bold tracking-tight" onClick={() => info && go(`/stats/exercise/${info.id}`)}>
            {info?.name ?? 'Упражнение удалено'}
          </button>
        </div>
        {info?.equipment === 'barbell' && (
          <button className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-card2 px-3 text-sm font-semibold" onClick={() => on.plates(ex.sets.find((s) => !s.done)?.weight ?? ex.sets[0]?.weight ?? 60)}>
            <PlateIcon size={18} /> Блины
          </button>
        )}
        <IconButton label="Действия с упражнением" className="-mr-1 text-muted" onClick={() => on.menu(ex.uid)}><MoreIcon /></IconButton>
      </div>
      <p className="-mt-2 mb-3 text-sm text-muted">
        {info ? `${MUSCLE_LABELS[info.muscle]} · ` : ''}{ex.repMin}–{ex.repMax} повт · отдых {ex.restSec}с
      </p>
      {info?.notes && (
        <p className="mb-2 flex gap-2 rounded-2xl bg-warn/12 px-3 py-2 text-sm text-warn"><NoteIcon size={18} className="mt-px shrink-0" />{info.notes}</p>
      )}
      <AdviceNote hint={ex.hint} tip={ex.tip} />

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
              onClick={() => on.set(ex.uid, i, { type: NEXT_TYPE[st.type] })}
              title="Тип подхода: обычный / разминка / дроп"
            >
              {TYPE_LABEL[st.type] || workIdx}
            </button>
            <NumField big value={st.weight} onChange={(v) => on.set(ex.uid, i, { weight: v ?? 0 })} placeholder={prev ? kg(prev.weight) : '0'} className={`relative ${flat}`} />
            <NumField big value={st.reps} step="int" onChange={(v) => on.set(ex.uid, i, { reps: v ?? 0 })} placeholder={prev ? String(prev.reps) : '0'} className={`relative ${flat}`} />
            <NumField value={st.rpe ?? null} allowEmpty onChange={(v) => on.set(ex.uid, i, { rpe: v })} placeholder="—" className={`relative text-muted ${flat}`} />
            <SetCheck done={st.done} onClick={() => on.done(ex, i)} />
          </div>
        )
      })}
      {!!ex.prev?.length && (
        <p className="mt-2 text-sm text-muted">Прошлый раз: {ex.prev.map((p) => `${kg(p.weight)}×${p.reps}`).join(', ')}</p>
      )}
      <div className="mt-3 flex gap-2">
        <Button className="flex-1 !px-2 whitespace-nowrap" onClick={() => on.add(ex)}>+ Подход</Button>
        <Button className="flex-1 !px-2 whitespace-nowrap" onClick={() => on.add(ex, 'drop')}>+ Дроп</Button>
        {ex.sets.length > 0 && (
          <IconButton label="Удалить последний подход" className="h-12 w-12 text-muted" onClick={() => on.removeLast(ex.uid)}>
            <MinusIcon />
          </IconButton>
        )}
      </div>
    </Card>
  )
}, (a, b) => a.ex === b.ex && a.info === b.info && a.on === b.on && JSON.stringify(a.place) === JSON.stringify(b.place))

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
