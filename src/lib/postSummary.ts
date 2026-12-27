import { MUSCLE_LABELS, type Exercise, type MuscleGroup, type Session, type SetType } from '../db/types'
import { isWorking, personalRecords, sessionVolume, type PRKind } from './stats'

/** Snapshot of a workout that goes into a post. Only what is shown, never local ids or personal notes of exercises. */
export interface PostSummary {
  v: 1
  volume: number
  sets: number
  exercises: { name: string; muscle: MuscleGroup; superset?: string; sets: { w: number; r: number; type: SetType; rpe?: number }[] }[]
  records: { name: string; kind: PRKind; weight: number; reps: number; value: number; previous: number }[]
}

const round = (n: number) => Math.round(n * 100) / 100

/** `history` is all sessions of the device: records can only be found by comparing with the past. */
export function buildSummary(session: Session, exercises: Map<number, Exercise>, history: Session[]): PostSummary {
  const name = (id: number) => exercises.get(id)?.name ?? 'Упражнение'
  const list = session.exercises
    .map((e) => ({
      name: name(e.exerciseId),
      muscle: exercises.get(e.exerciseId)?.muscle ?? ('other' as const),
      ...(e.superset ? { superset: e.superset } : {}),
      sets: e.sets.filter((s) => s.done && s.reps > 0).map((s) => ({ w: round(s.weight), r: s.reps, type: s.type, ...(s.rpe ? { rpe: s.rpe } : {}) })),
    }))
    .filter((e) => e.sets.length)
  return {
    v: 1,
    volume: round(sessionVolume(session)),
    sets: session.exercises.reduce((a, e) => a + e.sets.filter(isWorking).length, 0),
    exercises: list,
    records: personalRecords(history)
      .filter((p) => p.sessionId === session.id)
      .map((p) => ({ name: name(p.exerciseId), kind: p.kind, weight: round(p.weight), reps: p.reps, value: round(p.value), previous: round(p.previous) })),
  }
}

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
const str = (x: unknown) => (typeof x === 'string' ? x.slice(0, 120) : '')
const arr = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object') : [])
const oneOf = <T extends string>(x: unknown, all: readonly T[], other: T) => (all.includes(x as T) ? (x as T) : other)

/** Reads a snapshot made on another phone, maybe by another version of the app. Never throws. */
export function parseSummary(raw: unknown): PostSummary {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    v: 1,
    volume: num(o.volume),
    sets: num(o.sets),
    exercises: arr(o.exercises).map((e) => ({
      name: str(e.name) || 'Упражнение',
      muscle: oneOf(e.muscle, Object.keys(MUSCLE_LABELS) as MuscleGroup[], 'other'),
      ...(str(e.superset) ? { superset: str(e.superset) } : {}),
      sets: arr(e.sets).map((s) => ({ w: num(s.w), r: num(s.r), type: oneOf(s.type, ['normal', 'warmup', 'drop'] as const, 'normal'), ...(num(s.rpe) ? { rpe: num(s.rpe) } : {}) })),
    })),
    records: arr(o.records).map((p) => ({ name: str(p.name), kind: oneOf(p.kind, ['weight', 'e1rm', 'reps'] as const, 'weight'), weight: num(p.weight), reps: num(p.reps), value: num(p.value), previous: num(p.previous) })),
  }
}

/** "80 кг × 8", or just "12 повт" for body weight */
export const setText = (s: { w: number; r: number }) => (s.w > 0 ? `${s.w} кг × ${s.r}` : `${s.r} повт`)

/** The heaviest working set, for a one-line preview of an exercise */
export const bestSet = (sets: PostSummary['exercises'][number]['sets']) => {
  const work = sets.filter((s) => s.type !== 'warmup')
  return (work.length ? work : sets).reduce<(typeof sets)[number] | null>((a, s) => (!a || s.w > a.w || (s.w === a.w && s.r > a.r) ? s : a), null)
}
