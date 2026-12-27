import { epley1RM } from './oneRm'

export interface WorkSet {
  weight: number
  reps: number
}

export interface ProgressionConfig {
  sets: number
  repMin: number
  repMax: number
  weightStep: number
}

export type SuggestionKind = 'first' | 'add-reps' | 'add-weight' | 'deload'

export interface Suggestion {
  kind: SuggestionKind
  sets: WorkSet[]
  hint: string
}

export const roundToStep = (w: number, step: number) =>
  step > 0 ? Math.round(Math.round(w / step) * step * 1000) / 1000 : w

const floorToStep = (w: number, step: number) =>
  step > 0 ? Math.round(Math.floor(w / step + 1e-9) * step * 1000) / 1000 : w

/** Pad or trim the list so it has exactly `n` sets (extra sets copy the last one). */
function fit(sets: WorkSet[], n: number): WorkSet[] {
  if (sets.length === 0) return []
  const out = sets.slice(0, n).map((s) => ({ ...s }))
  while (out.length < n) out.push({ ...out[out.length - 1] })
  return out
}

/**
 * Double progression: reps first, then weight.
 * - all target sets reached the top of the range -> +weightStep, reps back to the bottom
 * - otherwise -> +1 rep on every set that is below the top (capped at the top)
 */
export function doubleProgression(last: WorkSet[], cfg: ProgressionConfig): Suggestion {
  const working = last.filter((s) => s.reps > 0)
  if (working.length === 0) {
    return { kind: 'first', sets: [], hint: 'Упражнение выполняется впервые: подберите рабочий вес' }
  }
  const prev = fit(working, cfg.sets)
  const allTop = working.length >= cfg.sets && working.slice(0, cfg.sets).every((s) => s.reps >= cfg.repMax)
  if (allTop) {
    const top = Math.max(...prev.map((s) => s.weight))
    const next = roundToStep(top + cfg.weightStep, cfg.weightStep)
    return {
      kind: 'add-weight',
      sets: prev.map(() => ({ weight: next, reps: cfg.repMin })),
      hint: `Все подходы выполнены на ${cfg.repMax} повторов. Новый вес: ${next} кг (+${cfg.weightStep}), по ${cfg.repMin} повторов`,
    }
  }
  return {
    kind: 'add-reps',
    sets: prev.map((s) => ({ weight: s.weight, reps: s.reps >= cfg.repMax ? s.reps : Math.min(s.reps + 1, cfg.repMax) })),
    hint: `Добавьте по одному повтору в подходах. После ${cfg.repMax} повторов во всех подходах вес увеличится`,
  }
}

/** Score of one session: heaviest working weight, then total reps at that weight. */
export function sessionScore(sets: WorkSet[]): [number, number] {
  const working = sets.filter((s) => s.reps > 0)
  if (!working.length) return [0, 0]
  const top = Math.max(...working.map((s) => s.weight))
  const reps = working.filter((s) => s.weight === top).reduce((a, s) => a + s.reps, 0)
  return [top, reps]
}

const beats = (a: [number, number], b: [number, number]) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])

/**
 * Stalled = the last `window` sessions did not beat the best result before them.
 * `history` is ordered oldest -> newest, one entry per session.
 */
export function isStalled(history: WorkSet[][], window = 3): boolean {
  if (history.length < window + 1) return false
  const before = history.slice(0, history.length - window)
  const recent = history.slice(-window)
  let best = sessionScore(before[0])
  for (const s of before.slice(1)) {
    const sc = sessionScore(s)
    if (beats(sc, best)) best = sc
  }
  return !recent.some((s) => beats(sessionScore(s), best))
}

export function deload(last: WorkSet[], cfg: ProgressionConfig, pct = 0.1): Suggestion {
  const prev = fit(last.filter((s) => s.reps > 0), cfg.sets)
  const top = Math.max(...prev.map((s) => s.weight))
  const w = floorToStep(top * (1 - pct), cfg.weightStep)
  return {
    kind: 'deload',
    sets: prev.map(() => ({ weight: w, reps: cfg.repMax })),
    hint: `Три тренировки без прогресса. Рекомендуется разгрузка: ${w} кг (−${Math.round(pct * 100)}%)`,
  }
}

/** Full suggestion for the next session from the history of an exercise (oldest -> newest). */
export function suggestNext(history: WorkSet[][], cfg: ProgressionConfig): Suggestion {
  const last = history[history.length - 1] ?? []
  const plain = doubleProgression(last, cfg)
  // Hitting the top of the range is progress by definition (also after the range was changed),
  // so deload is only for sessions that did not get there.
  if (plain.kind !== 'add-weight' && last.filter((s) => s.reps > 0).length && isStalled(history)) return deload(last, cfg)
  return plain
}

export const bestE1RM = (sets: WorkSet[]) => Math.max(0, ...sets.map((s) => epley1RM(s.weight, s.reps)))
