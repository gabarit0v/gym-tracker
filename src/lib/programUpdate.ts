import type { Exercise, Program, ProgramExercise, Session, SessionExercise } from '../db/types'
import { uid } from './id'

const workSets = (e: SessionExercise) => e.sets.filter((s) => s.type === 'normal').length

/**
 * The day of a program as it was really trained: exercises, their order, number of sets and supersets.
 * Takes the workout BEFORE unfinished sets are dropped: an exercise skipped today was not removed on purpose.
 * Rep ranges and rest are not touched, they are edited in the program.
 */
export function dayFromSession(old: ProgramExercise[], list: SessionExercise[], exercises: Map<number, Exercise>): ProgramExercise[] {
  const pool = [...old]
  return list.map((e) => {
    const at = pool.findIndex((p) => p.exerciseId === e.exerciseId)
    const was = at >= 0 ? pool.splice(at, 1)[0] : undefined
    const pe: ProgramExercise = was ? { ...was } : { uid: uid(), exerciseId: e.exerciseId, ...(e.dropset ? { dropset: true } : {}) }
    const n = workSets(e)
    if (n && n !== (pe.sets ?? exercises.get(e.exerciseId)?.sets)) pe.sets = n
    if (e.superset) pe.superset = e.superset
    else delete pe.superset
    return pe
  })
}

/** Who is grouped with whom; letters themselves do not matter */
const groups = (l: ProgramExercise[]) => l.map((e) => (e.superset ? l.filter((x) => x.superset === e.superset).map((x) => x.exerciseId).join('+') : '')).join()

/** Short list of differences for the screen. Empty = the program already matches. */
export function dayChanges(old: ProgramExercise[], next: ProgramExercise[], exercises: Map<number, Exercise>): string[] {
  const out: string[] = []
  const kept = new Set(next.map((e) => e.uid))
  const before = new Map(old.map((e) => [e.uid, e]))
  const added = next.filter((e) => !before.has(e.uid)).length
  const removed = old.filter((e) => !kept.has(e.uid)).length
  if (added) out.push(`добавлено упражнений: ${added}`)
  if (removed) out.push(`удалено упражнений: ${removed}`)
  if (old.filter((e) => kept.has(e.uid)).map((e) => e.uid).join() !== next.filter((e) => before.has(e.uid)).map((e) => e.uid).join()) out.push('порядок упражнений')
  const sets = (e: ProgramExercise) => e.sets ?? exercises.get(e.exerciseId)?.sets
  if (next.some((e) => before.has(e.uid) && sets(e) !== sets(before.get(e.uid)!))) out.push('количество подходов')
  if (!added && !removed && groups(old) !== groups(next) && [...groups(old).split(',')].sort().join() !== [...groups(next).split(',')].sort().join()) out.push('суперсеты')
  return out
}

/** The day this workout was started from, if it still exists */
export const dayOf = (s: Pick<Session, 'dayId'>, program?: Program) => program?.days.find((d) => d.id === s.dayId)
