import type { Exercise, MuscleGroup, Session, SetEntry } from '../db/types'
import { epley1RM } from './oneRm'
import { dayKey, weekStart } from './dates'

export const isWorking = (s: SetEntry) => s.done && s.type !== 'warmup' && s.reps > 0
export const setVolume = (s: SetEntry) => (isWorking(s) ? s.weight * s.reps : 0)

export const sessionVolume = (s: Session) =>
  s.exercises.reduce((a, e) => a + e.sets.reduce((b, st) => b + setVolume(st), 0), 0)

export const sessionSetCount = (s: Session) =>
  s.exercises.reduce((a, e) => a + e.sets.filter(isWorking).length, 0)

export interface ExercisePoint {
  sessionId: number
  date: number
  bestWeight: number
  e1rm: number
  volume: number
  sets: SetEntry[]
}

/** One point per session for an exercise, oldest first. Only finished sessions. */
export function exerciseHistory(sessions: Session[], exerciseId: number): ExercisePoint[] {
  const out: ExercisePoint[] = []
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    if (s.status !== 'done') continue
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets)
    const work = sets.filter(isWorking)
    if (!work.length) continue
    out.push({
      sessionId: s.id!,
      date: s.startedAt,
      bestWeight: Math.max(...work.map((x) => x.weight)),
      e1rm: Math.max(...work.map((x) => epley1RM(x.weight, x.reps))),
      volume: work.reduce((a, x) => a + x.weight * x.reps, 0),
      sets: sets.filter((x) => x.done),
    })
  }
  return out
}

export interface WeekTonnage {
  week: number
  total: number
  byMuscle: Partial<Record<MuscleGroup, number>>
}

export function weeklyTonnage(sessions: Session[], exercises: Map<number, Exercise>, weeks = 12, now = Date.now()): WeekTonnage[] {
  const first = weekStart(now) - (weeks - 1) * 7 * 86400000
  const buckets = new Map<number, WeekTonnage>()
  for (let i = 0; i < weeks; i++) {
    // Use the real week start of a mid-week timestamp to stay correct across DST changes
    const w = weekStart(first + i * 7 * 86400000 + 3 * 86400000)
    buckets.set(w, { week: w, total: 0, byMuscle: {} })
  }
  for (const s of sessions) {
    if (s.status !== 'done') continue
    const b = buckets.get(weekStart(s.startedAt))
    if (!b) continue
    for (const e of s.exercises) {
      const v = e.sets.reduce((a, st) => a + setVolume(st), 0)
      if (!v) continue
      const m = exercises.get(e.exerciseId)?.muscle ?? 'other'
      b.total += v
      b.byMuscle[m] = (b.byMuscle[m] ?? 0) + v
    }
  }
  return [...buckets.values()]
}

/** Number of finished sessions per local day */
export function trainingDays(sessions: Session[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of sessions) if (s.status === 'done') m.set(dayKey(s.startedAt), (m.get(dayKey(s.startedAt)) ?? 0) + 1)
  return m
}

export type PRKind = 'weight' | 'e1rm' | 'reps'

export interface PR {
  sessionId: number
  date: number
  exerciseId: number
  kind: PRKind
  weight: number
  reps: number
  value: number
  previous: number
}

/**
 * Walk all sessions chronologically and record every time a record was beaten.
 * The first session of an exercise only sets the baseline (no PR spam).
 */
export function personalRecords(sessions: Session[]): PR[] {
  const best = new Map<number, { weight: number; e1rm: number; repsAt: Map<number, number> }>()
  const prs: PR[] = []
  for (const s of [...sessions].filter((x) => x.status === 'done').sort((a, b) => a.startedAt - b.startedAt)) {
    const perEx = new Map<number, SetEntry[]>()
    for (const e of s.exercises) perEx.set(e.exerciseId, [...(perEx.get(e.exerciseId) ?? []), ...e.sets.filter(isWorking)])
    for (const [exId, sets] of perEx) {
      if (!sets.length) continue
      const b = best.get(exId)
      const topSet = sets.reduce((a, x) => (x.weight > a.weight || (x.weight === a.weight && x.reps > a.reps) ? x : a))
      const e1Set = sets.reduce((a, x) => (epley1RM(x.weight, x.reps) > epley1RM(a.weight, a.reps) ? x : a))
      const e1 = epley1RM(e1Set.weight, e1Set.reps)
      if (!b) {
        const repsAt = new Map<number, number>()
        for (const x of sets) repsAt.set(x.weight, Math.max(repsAt.get(x.weight) ?? 0, x.reps))
        best.set(exId, { weight: topSet.weight, e1rm: e1, repsAt })
        continue
      }
      const base = { sessionId: s.id!, date: s.startedAt, exerciseId: exId }
      if (topSet.weight > b.weight) {
        prs.push({ ...base, kind: 'weight', weight: topSet.weight, reps: topSet.reps, value: topSet.weight, previous: b.weight })
        b.weight = topSet.weight
      }
      if (e1 > b.e1rm) {
        prs.push({ ...base, kind: 'e1rm', weight: e1Set.weight, reps: e1Set.reps, value: e1, previous: b.e1rm })
        b.e1rm = e1
      }
      const seen = new Set<number>()
      for (const x of [...sets].sort((p, q) => q.reps - p.reps)) {
        if (seen.has(x.weight)) continue
        seen.add(x.weight)
        const prev = b.repsAt.get(x.weight)
        if (prev !== undefined && x.reps > prev && x.weight > 0) {
          prs.push({ ...base, kind: 'reps', weight: x.weight, reps: x.reps, value: x.reps, previous: prev })
        }
        b.repsAt.set(x.weight, Math.max(prev ?? 0, x.reps))
      }
    }
  }
  return prs.reverse()
}
