import { db } from './db'
import { getSettings } from './settings'
import type { Exercise, ProgramExercise, Session, SessionExercise, SetEntry, Visibility } from './types'
import type { Photo } from '../lib/photo'
import { suggestNext, roundToStep, type WorkSet } from '../lib/progression'
import { isWorking } from '../lib/stats'
import { uid } from '../lib/id'
import { gather } from '../lib/supersets'

/** Working sets of an exercise per finished session, oldest -> newest */
const doneSessions = () => db.sessions.where('status').equals('done').sortBy('startedAt')

export async function exerciseWorkHistory(exerciseId: number, limit = 8, all?: Session[]): Promise<WorkSet[][]> {
  const sessions = all ?? (await doneSessions())
  const out: WorkSet[][] = []
  for (const s of sessions) {
    const sets = s.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => e.sets.filter((x) => isWorking(x) && x.type === 'normal'))
      .map((x) => ({ weight: x.weight, reps: x.reps }))
    if (sets.length) out.push(sets)
  }
  return out.slice(-limit)
}

/** `all`: finished workouts, oldest first, when they are already read */
export async function buildSessionExercise(ex: Exercise, pe?: Partial<ProgramExercise>, all?: Session[]): Promise<SessionExercise> {
  const settings = await getSettings()
  const cfg = {
    sets: pe?.sets ?? ex.sets,
    repMin: pe?.repMin ?? ex.repMin,
    repMax: pe?.repMax ?? ex.repMax,
    weightStep: ex.weightStep,
  }
  const history = await exerciseWorkHistory(ex.id!, undefined, all)
  const sug = suggestNext(history, cfg)
  const last = history[history.length - 1] ?? []
  let planned: WorkSet[]
  if (settings.prefill === 'last' && last.length) {
    planned = Array.from({ length: cfg.sets }, (_, i) => last[Math.min(i, last.length - 1)])
  } else if (sug.sets.length) {
    planned = sug.sets
  } else {
    planned = Array.from({ length: cfg.sets }, () => ({ weight: 0, reps: cfg.repMin }))
  }
  const sets: SetEntry[] = planned.map((p) => ({ weight: p.weight, reps: p.reps, type: 'normal', done: false, rpe: null }))
  if (pe?.dropset && sets.length) {
    const lastSet = sets[sets.length - 1]
    sets.push({ weight: roundToStep(lastSet.weight * 0.8, ex.weightStep), reps: cfg.repMin, type: 'drop', done: false, rpe: null })
  }
  return {
    uid: uid(),
    exerciseId: ex.id!,
    repMin: cfg.repMin,
    repMax: cfg.repMax,
    restSec: pe?.restSec ?? ex.restSec,
    superset: pe?.superset || undefined,
    dropset: pe?.dropset,
    hint: sug.hint,
    prev: last,
    sets,
  }
}

export async function getActiveSession(): Promise<Session | undefined> {
  return db.sessions.where('status').equals('active').first()
}

export async function startWorkout(programId?: number, dayId?: string): Promise<number> {
  const active = await getActiveSession()
  if (active) return active.id!
  const session: Session = { status: 'active', startedAt: Date.now(), exercises: [], notes: '' }
  if (programId != null) {
    const program = await db.programs.get(programId)
    const day = program?.days.find((d) => d.id === dayId)
    if (program && day) {
      session.programId = program.id
      session.programName = program.name
      session.dayId = day.id
      session.dayName = day.name
      // the history is read once, not once per exercise: it can be years long
      const [all, list] = await Promise.all([doneSessions(), db.exercises.bulkGet(day.exercises.map((pe) => pe.exerciseId))])
      for (const [i, pe] of day.exercises.entries()) {
        const ex = list[i]
        if (ex) session.exercises.push(await buildSessionExercise(ex, pe, all))
      }
      session.exercises = gather(session.exercises)
    }
  }
  return db.sessions.add(session)
}

export async function saveSession(s: Session) {
  await db.sessions.put(s)
}

/** `finishedAt` may be earlier than now: the time stops when the save screen opens */
export async function finishWorkout(s: Session, finishedAt = Date.now()) {
  const exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
    .filter((e) => e.sets.length > 0)
  await db.sessions.put({ ...s, exercises: gather(exercises), status: 'done', finishedAt })
}

export async function discardWorkout(id: number) {
  await db.sessions.delete(id)
  await db.kv.delete(FINISHING)
}

// ---------- the save screen ----------
// What was chosen there is kept on the phone: iPhone may close the app while a photo is being taken.
const FINISHING = 'finishing'
export interface Finishing {
  sessionId: number
  finishedAt: number
  visibility: Visibility
  photos: Photo[]
  /** counts as this day of the program, so that the next day is offered next time */
  countDay: boolean
  updateProgram: boolean
}

/** Stops the clock. Choices made earlier for the same workout stay. */
export async function beginFinishing(sessionId: number, finishedAt = Date.now()): Promise<Finishing> {
  const had = await getFinishing(sessionId)
  const f: Finishing = had ? { ...had, finishedAt } : { sessionId, finishedAt, visibility: (await getSettings()).visibility, photos: [], countDay: true, updateProgram: false }
  await db.kv.put({ key: FINISHING, value: f })
  return f
}
export async function getFinishing(sessionId: number): Promise<Finishing | undefined> {
  const f = (await db.kv.get(FINISHING))?.value as Finishing | undefined
  return f?.sessionId === sessionId ? f : undefined
}
export const saveFinishing = (f: Finishing) => db.kv.put({ key: FINISHING, value: f })

/** Saves the workout and, if asked, the changed day of the program: both or nothing. */
export async function completeWorkout(s: Session, f: Finishing, day?: ProgramExercise[]) {
  await db.transaction('rw', [db.sessions, db.programs, db.kv], async () => {
    if (day && s.programId != null)
      await db.programs.where('id').equals(s.programId).modify((p) => {
        p.days = p.days.map((d) => (d.id === s.dayId ? { ...d, exercises: day } : d))
      })
    await finishWorkout({ ...s, visibility: f.visibility, ...(f.countDay ? {} : { dayId: undefined }) }, f.finishedAt)
    await db.kv.delete(FINISHING)
  })
}
