import type { BodyEntry, Exercise, MuscleGroup, Session } from '../db/types'
import { dayKey, weekStart } from './dates'
import { exerciseHistory, periodTotals, personalRecords, sessionVolume, setVolume, trainingDays, type PeriodTotals, type PR } from './stats'

/** A calendar month ("2026-11") or year ("2026"). `to` is the first moment after it. */
export interface Period {
  id: string
  kind: 'month' | 'year'
  from: number
  to: number
}

const month = (y: number, m: number): Period => {
  const d = new Date(y, m, 1)
  return { id: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, kind: 'month', from: d.getTime(), to: new Date(y, m + 1, 1).getTime() }
}
const year = (y: number): Period => ({ id: String(y), kind: 'year', from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime() })

export function parsePeriod(id: string): Period | null {
  const m = /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/.exec(id)
  if (!m) return null
  return m[2] ? month(+m[1], +m[2] - 1) : year(+m[1])
}

export const previousPeriod = (p: Period): Period => {
  const d = new Date(p.from)
  return p.kind === 'month' ? month(d.getFullYear(), d.getMonth() - 1) : year(d.getFullYear() - 1)
}

export function periodTitle(p: Period): string {
  const d = new Date(p.from)
  if (p.kind === 'year') return `${d.getFullYear()} год`
  const name = d.toLocaleDateString('ru-RU', { month: 'long' })
  return `${name[0].toUpperCase()}${name.slice(1)} ${d.getFullYear()}`
}

/** All months and years with at least one finished workout, newest first. A year goes before its December. */
export function recapPeriods(sessions: Pick<Session, 'status' | 'startedAt'>[]): Period[] {
  const all = new Map<string, Period>()
  for (const s of sessions) {
    if (s.status !== 'done') continue
    const d = new Date(s.startedAt)
    for (const p of [month(d.getFullYear(), d.getMonth()), year(d.getFullYear())]) all.set(p.id, p)
  }
  return [...all.values()].sort((a, b) => b.to - a.to || (a.kind === 'year' ? -1 : 1))
}

export const isFinished = (p: Period, now: number) => p.to <= now

const FRESH = { month: 31, year: 62 } // days

/** The report to announce: just finished and not opened yet. Old months of an imported history stay quiet. */
export const freshRecap = (periods: Period[], seen: string[], now: number): Period | null =>
  periods.find((p) => isFinished(p, now) && now - p.to < FRESH[p.kind] * 86400000 && !seen.includes(p.id)) ?? null

/** Weeks in a row with a workout, up to now. The current week does not break the streak until it is over. */
export function weekStreak(sessions: Session[], now: number): number {
  const weeks = new Set(sessions.filter((s) => s.status === 'done').map((s) => weekStart(s.startedAt)))
  const back = (w: number) => weekStart(w - 3 * 86400000) // middle of the previous week, safe across clock changes
  let w = weekStart(now)
  if (!weeks.has(w)) w = back(w)
  let n = 0
  for (; weeks.has(w); w = back(w)) n++
  return n
}

export interface Progress {
  exerciseId: number
  from: number
  to: number
}

export interface Recap {
  totals: PeriodTotals
  /** same period before this one, null when there is no history to compare with */
  previous: PeriodTotals | null
  days: Map<string, number>
  /** workouts per month, for a year only */
  months: number[]
  prs: PR[]
  /** growth of estimated 1RM, biggest percent first */
  progress: Progress[]
  muscles: { muscle: MuscleGroup; volume: number; share: number }[]
  favorite: { exerciseId: number; sets: number } | null
  best: { session: Session; volume: number } | null
  bodyWeight: { from: number; to: number } | null
}

export function buildRecap(p: Period, sessions: Session[], exercises: Map<number, Exercise>, body: BodyEntry[]): Recap {
  const done = sessions.filter((s) => s.status === 'done')
  const inside = done.filter((s) => s.startedAt >= p.from && s.startedAt < p.to)
  const before = previousPeriod(p)
  const prev = periodTotals(done, before.from, before.to)

  const months = p.kind === 'year' ? Array<number>(12).fill(0) : []
  if (p.kind === 'year') for (const s of inside) months[new Date(s.startedAt).getMonth()]++

  const volume = new Map<MuscleGroup, number>()
  const sets = new Map<number, number>()
  for (const s of inside)
    for (const e of s.exercises) {
      const v = e.sets.reduce((a, x) => a + setVolume(x), 0)
      const m = exercises.get(e.exerciseId)?.muscle ?? 'other'
      if (v) volume.set(m, (volume.get(m) ?? 0) + v)
      const n = e.sets.filter((x) => x.done && x.type !== 'warmup' && x.reps > 0).length
      if (n) sets.set(e.exerciseId, (sets.get(e.exerciseId) ?? 0) + n)
    }
  const total = [...volume.values()].reduce((a, v) => a + v, 0)

  // compared with the best result before the period, or with the first one inside it for a new exercise
  const progress: Progress[] = []
  for (const exerciseId of sets.keys()) {
    const h = exerciseHistory(done, exerciseId)
    const now = h.filter((x) => x.date >= p.from && x.date < p.to)
    const past = h.filter((x) => x.date < p.from)
    if (!now.length) continue
    const from = past.length ? Math.max(...past.map((x) => x.e1rm)) : now[0].e1rm
    const to = Math.max(...now.map((x) => x.e1rm))
    if (from > 0 && to > from) progress.push({ exerciseId, from, to })
  }

  const weights = body
    .filter((b) => b.weight != null && b.date >= dayKey(p.from) && b.date < dayKey(p.to))
    .sort((a, b) => a.date.localeCompare(b.date))
  const fav = [...sets.entries()].sort((a, b) => b[1] - a[1])[0]
  const best = inside.map((session) => ({ session, volume: sessionVolume(session) })).sort((a, b) => b.volume - a.volume)[0]

  return {
    totals: periodTotals(done, p.from, p.to),
    previous: prev.count ? prev : null,
    days: trainingDays(inside),
    months,
    prs: personalRecords(done).filter((r) => r.date >= p.from && r.date < p.to),
    progress: progress.sort((a, b) => b.to / b.from - a.to / a.from),
    muscles: [...volume.entries()].sort((a, b) => b[1] - a[1]).map(([muscle, v]) => ({ muscle, volume: v, share: v / total })),
    favorite: fav ? { exerciseId: fav[0], sets: fav[1] } : null,
    best: best && best.volume > 0 ? best : null,
    bodyWeight: weights.length > 1 ? { from: weights[0].weight!, to: weights[weights.length - 1].weight! } : null,
  }
}
