import type { Equipment, Exercise, MuscleGroup } from '../db/types'

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е')

// Order matters: the first matching rule wins ("румынская тяга" must not fall into back)
const MUSCLE_RULES: [MuscleGroup, string[]][] = [
  ['hamstrings', ['румын', 'сгибание ног']],
  ['quads', ['жим ног', 'разгибание ног', 'присед', 'выпад']],
  ['glutes', ['отведение бедра', 'сведение бедра', 'ягодич', 'мост']],
  ['calves', ['носки', 'икр']],
  ['abs', ['пресс', 'скруч']],
  ['triceps', ['трицепс', 'француз']],
  ['biceps', ['бицепс', 'сгибание рук', 'молот', 'скотт']],
  ['shoulders', ['от плеч', 'мах', 'дельт', 'обратная развод', 'армейск']],
  ['chest', ['жим леж', 'жим от груди', 'бабочка', 'сведение рук', 'кроссовер', 'отжим']],
  ['back', ['тяга', 'подтяг', 'пуловер', 'разгибание спины', 'гиперэкст']],
  ['forearms', ['предплеч', 'запяст']],
]

export function guessMuscle(name: string): MuscleGroup {
  const n = norm(name)
  return MUSCLE_RULES.find(([, keys]) => keys.some((k) => n.includes(k)))?.[0] ?? 'other'
}

export function guessEquipment(name: string): Equipment {
  const n = norm(name)
  if (n.includes('гиперэкст') || n.includes('подтяг') || n.includes('собственный')) return 'bodyweight'
  if (n.includes('штанг') || n.includes('т-гриф')) return 'barbell'
  if (n.includes('гантел')) return 'dumbbell'
  if (n.includes('блок') || n.includes('кроссовер') || n.includes('канат')) return 'cable'
  return 'machine'
}

const BUCKETS: [number, [number, number]][] = [
  [8, [5, 8]],
  [10, [6, 10]],
  [12, [8, 12]],
  [15, [10, 15]],
  [20, [15, 20]],
]

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y)
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0
}

/**
 * Builds an exercise card from the name and what we saw in the imported history.
 * `workReps` = reps of every working (non-warmup) set, one list per session.
 */
export function guessExercise(name: string, workReps: number[][]): Omit<Exercise, 'id'> {
  const equipment = guessEquipment(name)
  const all = workReps.flat().sort((a, b) => a - b)
  const p75 = all.length ? all[Math.min(all.length - 1, Math.floor(all.length * 0.75))] : 12
  const bucket = (BUCKETS.find(([top]) => p75 <= top) ?? BUCKETS[BUCKETS.length - 1])[1]
  const sets = Math.min(5, Math.max(2, median(workReps.map((r) => r.length)) || 3))
  return {
    name,
    muscle: guessMuscle(name),
    equipment,
    notes: '',
    restSec: equipment === 'barbell' ? 150 : equipment === 'machine' || equipment === 'cable' ? 90 : 90,
    sets,
    repMin: bucket[0],
    repMax: bucket[1],
    weightStep: equipment === 'dumbbell' ? 2 : equipment === 'machine' ? 5 : 2.5,
  }
}
