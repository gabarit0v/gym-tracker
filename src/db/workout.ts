import { db } from './db'
import { getSettings } from './settings'
import type { Exercise, ProgramExercise, Session, SessionExercise, SetEntry } from './types'
import { suggestNext, roundToStep, type WorkSet } from '../lib/progression'
import { isWorking } from '../lib/stats'
import { uid } from '../lib/id'
import { gather } from '../lib/supersets'

/** Working sets of an exercise per finished session, oldest -> newest */
export async function exerciseWorkHistory(exerciseId: number, limit = 8): Promise<WorkSet[][]> {
  const sessions = await db.sessions.where('status').equals('done').sortBy('startedAt')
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

export async function buildSessionExercise(ex: Exercise, pe?: Partial<ProgramExercise>): Promise<SessionExercise> {
  const settings = await getSettings()
  const cfg = {
    sets: pe?.sets ?? ex.sets,
    repMin: pe?.repMin ?? ex.repMin,
    repMax: pe?.repMax ?? ex.repMax,
    weightStep: ex.weightStep,
  }
  const history = await exerciseWorkHistory(ex.id!)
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
      for (const pe of day.exercises) {
        const ex = await db.exercises.get(pe.exerciseId)
        if (ex) session.exercises.push(await buildSessionExercise(ex, pe))
      }
      session.exercises = gather(session.exercises)
    }
  }
  return db.sessions.add(session)
}

export async function saveSession(s: Session) {
  await db.sessions.put(s)
}

export async function finishWorkout(s: Session) {
  const exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
    .filter((e) => e.sets.length > 0)
  await db.sessions.put({ ...s, exercises: gather(exercises), status: 'done', finishedAt: Date.now() })
}

export async function discardWorkout(id: number) {
  await db.sessions.delete(id)
}
