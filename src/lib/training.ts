import { MUSCLE_LABELS, type Exercise, type MuscleGroup, type Program, type Session, type SetType } from '../db/types'
import { DAY, dayKey, weekStart } from './dates'
import { nameKey } from './names'
import { epley1RM } from './oneRm'
import { sessionVolume } from './stats'

// What a person shows in the profile: the whole history in a compact form, so that friends can look and compare.
// Never included: notes, body measurements, demo data, local ids.

export interface Overview {
  v: 1
  workouts: number
  /** first workout, ms */
  since: number
  weeks: { week: string; min: number; volume: number; n: number }[] // week = its Monday, YYYY-MM-DD
  programs: { name: string; days: { name: string; exercises: { name: string; sets: number; reps: [number, number]; superset?: string }[] }[] }[]
}

type ShortSet = [weight: number, reps: number, type?: 'w' | 'd']
export interface History {
  v: 1
  exercises: { name: string; muscle: MuscleGroup; id?: string }[] // id of the shared library, same for everybody
  /** d = start, m = minutes, t = title, e = [number of the exercise in the list above, its sets] */
  workouts: { d: number; m: number; t: string; e: [number, ShortSet[]][] }[]
}

const MAX_WORKOUTS = 1500 // years of training; keeps the row on the server small
const round = (n: number) => Math.round(n * 100) / 100
/** A forgotten "finish" button must not turn into a 20 hour workout on the chart */
const minutes = (s: Session) => Math.min(360, Math.max(0, Math.round(((s.finishedAt ?? s.startedAt) - s.startedAt) / 60000)))

/** Not for the shared history: it is seen by everybody who may open the profile */
export const isHidden = (s: Session) => !!s.visibility && s.visibility !== 'all'

/** `withHidden` is only for looking at my own workouts on this phone */
export function buildTraining(allSessions: Session[], exerciseList: Exercise[], programs: Program[], withHidden = false): { overview: Overview; history: History } {
  const byId = new Map(exerciseList.map((e) => [e.id!, e]))
  const sessions = allSessions.filter((s) => s.status === 'done' && !s.isDemo && (withHidden || !isHidden(s))).sort((a, b) => b.startedAt - a.startedAt)

  const weeks = new Map<string, Overview['weeks'][number]>()
  for (const s of sessions) {
    const week = dayKey(weekStart(s.startedAt))
    const w = weeks.get(week) ?? { week, min: 0, volume: 0, n: 0 }
    weeks.set(week, { week, min: w.min + minutes(s), volume: round(w.volume + sessionVolume(s)), n: w.n + 1 })
  }

  const exercises: History['exercises'] = []
  const numbers = new Map<number, number>()
  const numberOf = (id: number) => {
    if (!numbers.has(id)) {
      const e = byId.get(id)
      numbers.set(id, exercises.push({ name: e?.name ?? 'Упражнение', muscle: e?.muscle ?? 'other', ...(e?.sharedId ? { id: e.sharedId } : {}) }) - 1)
    }
    return numbers.get(id)!
  }
  const workouts = sessions.slice(0, MAX_WORKOUTS).map((s): History['workouts'][number] => ({
    d: s.startedAt,
    m: minutes(s),
    t: (s.dayName ?? '').slice(0, 80),
    e: s.exercises
      .map((e): [number, ShortSet[]] => [
        e.exerciseId,
        e.sets.filter((x) => x.done && x.reps > 0).map((x): ShortSet => (x.type === 'normal' ? [round(x.weight), x.reps] : [round(x.weight), x.reps, x.type === 'warmup' ? 'w' : 'd'])),
      ])
      .filter(([, sets]) => sets.length)
      .map(([id, sets]) => [numberOf(id), sets]),
  }))

  return {
    overview: {
      v: 1,
      workouts: sessions.length,
      since: sessions.at(-1)?.startedAt ?? 0,
      weeks: [...weeks.values()],
      programs: programs
        .filter((p) => !p.isDemo)
        .sort((a, b) => a.order - b.order)
        .slice(0, 40)
        .map((p) => ({
          name: p.name.slice(0, 80),
          days: p.days.slice(0, 20).map((d) => ({
            name: d.name.slice(0, 80),
            exercises: d.exercises.flatMap((x) => {
              const e = byId.get(x.exerciseId)
              return e ? [{ name: e.name.slice(0, 120), sets: x.sets ?? e.sets, reps: [x.repMin ?? e.repMin, x.repMax ?? e.repMax] as [number, number], ...(x.superset ? { superset: x.superset } : {}) }] : []
            }),
          })),
        })),
    },
    history: { v: 1, exercises, workouts },
  }
}

// ---------- reading what came from another phone, maybe from another version of the app: never throws ----------
type Raw = Record<string, unknown>
const obj = (x: unknown): Raw => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Raw) : {})
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
const str = (x: unknown) => (typeof x === 'string' ? x.slice(0, 120) : '')

export function parseOverview(raw: unknown): Overview {
  const o = obj(raw)
  return {
    v: 1,
    workouts: num(o.workouts),
    since: num(o.since),
    weeks: arr(o.weeks).map(obj).map((w) => ({ week: str(w.week), min: num(w.min), volume: num(w.volume), n: num(w.n) })),
    programs: arr(o.programs).map(obj).map((p) => ({
      name: str(p.name) || 'Программа',
      days: arr(p.days).map(obj).map((d) => ({
        name: str(d.name) || 'День',
        exercises: arr(d.exercises).map(obj).map((e) => ({ name: str(e.name) || 'Упражнение', sets: num(e.sets), reps: [num(arr(e.reps)[0]), num(arr(e.reps)[1])] as [number, number], ...(str(e.superset) ? { superset: str(e.superset) } : {}) })),
      })),
    })),
  }
}

export function parseHistory(raw: unknown): History {
  const o = obj(raw)
  const exercises = arr(o.exercises).map(obj).map((e) => ({
    name: str(e.name) || 'Упражнение',
    muscle: (str(e.muscle) in MUSCLE_LABELS ? e.muscle : 'other') as MuscleGroup,
    ...(str(e.id) ? { id: str(e.id) } : {}),
  }))
  return {
    v: 1,
    exercises,
    workouts: arr(o.workouts).map(obj).map((w) => ({
      d: num(w.d),
      m: num(w.m),
      t: str(w.t),
      e: arr(w.e).flatMap((x): [number, ShortSet[]][] => {
        const [i, sets] = arr(x)
        if (typeof i !== 'number' || !exercises[i]) return []
        return [[i, arr(sets).map(arr).map((s): ShortSet => (s[2] === 'w' || s[2] === 'd' ? [num(s[0]), num(s[1]), s[2]] : [num(s[0]), num(s[1])]))]]
      }),
    })),
  }
}

export const setType = (s: ShortSet): SetType => (s[2] === 'w' ? 'warmup' : s[2] === 'd' ? 'drop' : 'normal')
export const workoutVolume = (w: History['workouts'][number]) => w.e.reduce((a, [, sets]) => a + sets.reduce((b, s) => b + (s[2] === 'w' ? 0 : s[0] * s[1]), 0), 0)

/** The last `count` weeks, oldest first, weeks without training are zeros */
export function lastWeeks(o: Overview, count: number, now = Date.now()): { week: number; min: number; volume: number; n: number }[] {
  const have = new Map(o.weeks.map((w) => [w.week, w]))
  return Array.from({ length: count }, (_, i) => {
    // aim at the middle of the week, so that a clock change does not shift it
    const week = weekStart(weekStart(now) - (count - 1 - i) * 7 * DAY + 3 * DAY)
    const w = have.get(dayKey(week))
    return { week, min: w?.min ?? 0, volume: w?.volume ?? 0, n: w?.n ?? 0 }
  })
}

// ---------- comparing ----------
export interface Point {
  date: number
  weight: number // heaviest set
  reps: number // most reps in one set
  e1rm: number
  volume: number
}
export interface ExerciseLine {
  key: string
  name: string
  muscle: MuscleGroup
  id?: string
  points: Point[] // one per workout, oldest first
}

export function exerciseLines(h: History, from = 0): ExerciseLine[] {
  const lines = new Map<string, ExerciseLine>()
  for (const w of [...h.workouts].sort((a, b) => a.d - b.d)) {
    if (w.d < from) continue
    const today = new Map<string, Point>() // the same exercise may appear twice in one workout
    for (const [i, all] of w.e) {
      const sets = all.filter((s) => s[2] !== 'w' && s[1] > 0)
      if (!sets.length) continue
      const e = h.exercises[i]
      const key = nameKey(e.name)
      const p = today.get(key) ?? { date: w.d, weight: 0, reps: 0, e1rm: 0, volume: 0 }
      for (const [weight, reps] of sets) {
        p.weight = Math.max(p.weight, weight)
        p.reps = Math.max(p.reps, reps)
        p.e1rm = Math.max(p.e1rm, epley1RM(weight, reps))
        p.volume += weight * reps
      }
      today.set(key, p)
      if (!lines.has(key)) lines.set(key, { key, name: e.name, muscle: e.muscle, id: e.id, points: [] })
    }
    for (const [key, p] of today) lines.get(key)!.points.push({ ...p, e1rm: round(p.e1rm), volume: round(p.volume) })
  }
  return [...lines.values()]
}

export type Metric = 'e1rm' | 'weight' | 'volume' | 'reps'
export const best = (l: ExerciseLine, m: Metric) => Math.max(0, ...l.points.map((p) => p[m]))

export interface Pair {
  key: string
  name: string
  muscle: MuscleGroup
  mine: ExerciseLine
  theirs: ExerciseLine
  /** nobody added weight (pull-ups, abs): only reps can be compared */
  bodyweight: boolean
}

/** The same exercises of two people: linked to one shared exercise, or called the same. Most trained first. */
export function pairUp(mine: ExerciseLine[], theirs: ExerciseLine[]): Pair[] {
  const byId = new Map(theirs.filter((l) => l.id).map((l) => [l.id!, l]))
  const byKey = new Map(theirs.map((l) => [l.key, l]))
  const used = new Set<ExerciseLine>()
  return mine
    .flatMap((m): Pair[] => {
      const t = (m.id ? byId.get(m.id) : undefined) ?? byKey.get(m.key)
      if (!t || used.has(t)) return []
      used.add(t)
      return [{ key: m.key, name: m.name, muscle: m.muscle, mine: m, theirs: t, bodyweight: !best(m, 'weight') && !best(t, 'weight') }]
    })
    .sort((a, b) => Math.min(b.mine.points.length, b.theirs.points.length) - Math.min(a.mine.points.length, a.theirs.points.length) || a.name.localeCompare(b.name, 'ru'))
}

export function totals(h: History, from = 0) {
  const list = h.workouts.filter((w) => w.d >= from)
  return { workouts: list.length, min: list.reduce((a, w) => a + w.m, 0), volume: list.reduce((a, w) => a + workoutVolume(w), 0) }
}
