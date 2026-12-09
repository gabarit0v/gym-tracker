import { db } from './db'
import type { Exercise, Program, Session, SetEntry } from './types'
import { uid } from '../lib/id'

type ExSeed = Omit<Exercise, 'id' | 'notes'> & { notes?: string }

const LIBRARY: ExSeed[] = [
  { name: 'Жим штанги лёжа', muscle: 'chest', equipment: 'barbell', sets: 3, repMin: 6, repMax: 10, weightStep: 2.5, restSec: 150 },
  { name: 'Жим гантелей на наклонной', muscle: 'chest', equipment: 'dumbbell', sets: 3, repMin: 8, repMax: 12, weightStep: 2, restSec: 120 },
  { name: 'Сведения в кроссовере', muscle: 'chest', equipment: 'cable', sets: 3, repMin: 12, repMax: 15, weightStep: 2.5, restSec: 60 },
  { name: 'Жим гантелей сидя', muscle: 'shoulders', equipment: 'dumbbell', sets: 3, repMin: 8, repMax: 12, weightStep: 2, restSec: 90 },
  { name: 'Махи гантелями в стороны', muscle: 'shoulders', equipment: 'dumbbell', sets: 3, repMin: 12, repMax: 20, weightStep: 1, restSec: 60 },
  { name: 'Тяга верхнего блока', muscle: 'back', equipment: 'cable', sets: 3, repMin: 10, repMax: 12, weightStep: 5, restSec: 90 },
  { name: 'Тяга горизонтального блока', muscle: 'back', equipment: 'cable', sets: 3, repMin: 10, repMax: 12, weightStep: 5, restSec: 90 },
  { name: 'Тяга Т-грифа', muscle: 'back', equipment: 'barbell', sets: 3, repMin: 8, repMax: 12, weightStep: 2.5, restSec: 120 },
  { name: 'Пуловер в блоке', muscle: 'back', equipment: 'cable', sets: 3, repMin: 12, repMax: 15, weightStep: 2.5, restSec: 60 },
  { name: 'Подтягивания', muscle: 'back', equipment: 'bodyweight', sets: 3, repMin: 6, repMax: 12, weightStep: 2.5, restSec: 120 },
  { name: 'Румынская тяга', muscle: 'hamstrings', equipment: 'barbell', sets: 3, repMin: 8, repMax: 12, weightStep: 2.5, restSec: 120 },
  { name: 'Гиперэкстензия', muscle: 'glutes', equipment: 'bodyweight', sets: 3, repMin: 12, repMax: 15, weightStep: 2.5, restSec: 60 },
  { name: 'Жим ногами', muscle: 'quads', equipment: 'machine', sets: 3, repMin: 10, repMax: 15, weightStep: 5, restSec: 120 },
  { name: 'Разгибания ног', muscle: 'quads', equipment: 'machine', sets: 3, repMin: 12, repMax: 15, weightStep: 2.5, restSec: 60 },
  { name: 'Подъёмы на носки', muscle: 'calves', equipment: 'machine', sets: 3, repMin: 12, repMax: 20, weightStep: 5, restSec: 60 },
  { name: 'Сгибания с гантелями на наклонной', muscle: 'biceps', equipment: 'dumbbell', sets: 3, repMin: 8, repMax: 12, weightStep: 1, restSec: 60 },
  { name: 'Молотки', muscle: 'biceps', equipment: 'dumbbell', sets: 3, repMin: 8, repMax: 12, weightStep: 1, restSec: 60 },
  { name: 'Разгибания на трицепс в блоке', muscle: 'triceps', equipment: 'cable', sets: 3, repMin: 10, repMax: 15, weightStep: 2.5, restSec: 60 },
  { name: 'Французский жим с гантелью', muscle: 'triceps', equipment: 'dumbbell', sets: 3, repMin: 8, repMax: 12, weightStep: 2, restSec: 90 },
  { name: 'Скручивания в тренажёре', muscle: 'abs', equipment: 'machine', sets: 3, repMin: 12, repMax: 20, weightStep: 5, restSec: 60 },
]

export async function seedIfEmpty() {
  const seeded = await db.kv.get('seeded')
  if (seeded) return
  await db.transaction('rw', [db.exercises, db.programs, db.sessions, db.body, db.kv], async () => {
    if ((await db.exercises.count()) === 0) {
      await db.exercises.bulkAdd(LIBRARY.map((e) => ({ notes: '', ...e })))
    }
    await seedDemo()
    await db.kv.put({ key: 'seeded', value: true })
  })
}

async function exId(name: string) {
  const e = await db.exercises.where('name').equals(name).first()
  return e!.id!
}

async function seedDemo() {
  const ids = Object.fromEntries(await Promise.all(LIBRARY.map(async (e) => [e.name, await exId(e.name)] as const)))
  const pe = (name: string, extra: Partial<Program['days'][number]['exercises'][number]> = {}) => ({ uid: uid(), exerciseId: ids[name], ...extra })
  const program: Program = {
    name: 'Демо: Push / Pull / Legs',
    order: 0,
    inRotation: true,
    isDemo: true,
    days: [
      { id: uid(), name: 'Push', exercises: [pe('Жим штанги лёжа'), pe('Жим гантелей на наклонной'), pe('Жим гантелей сидя'), pe('Махи гантелями в стороны', { superset: 'A' }), pe('Разгибания на трицепс в блоке', { superset: 'A', dropset: true })] },
      { id: uid(), name: 'Pull', exercises: [pe('Тяга верхнего блока'), pe('Тяга Т-грифа'), pe('Тяга горизонтального блока'), pe('Пуловер в блоке'), pe('Сгибания с гантелями на наклонной')] },
      { id: uid(), name: 'Legs', exercises: [pe('Жим ногами'), pe('Румынская тяга'), pe('Разгибания ног', { sets: 2 }), pe('Подъёмы на носки')] },
    ],
  }
  const programId = await db.programs.add(program)

  // ~6 weeks of fake history so the charts are not empty
  const start: Record<string, [number, number]> = {
    'Жим штанги лёжа': [65, 7], 'Жим гантелей на наклонной': [22, 9], 'Жим гантелей сидя': [18, 9],
    'Махи гантелями в стороны': [8, 13], 'Разгибания на трицепс в блоке': [25, 11], 'Тяга верхнего блока': [60, 10],
    'Тяга Т-грифа': [40, 9], 'Тяга горизонтального блока': [55, 10], 'Пуловер в блоке': [20, 12],
    'Сгибания с гантелями на наклонной': [10, 9], 'Жим ногами': [120, 10], 'Румынская тяга': [60, 9],
    'Разгибания ног': [35, 12], 'Подъёмы на носки': [60, 13],
  }
  const state = new Map(Object.entries(start))
  const sessions: Session[] = []
  const now = Date.now()
  for (let i = 0; i < 15; i++) {
    const day = program.days[i % 3]
    const startedAt = now - (44 - i * 3) * 86400000 + 18 * 3600000 - (new Date(now).getHours() * 3600000)
    const exercises = day.exercises.map((p) => {
      const lib = LIBRARY.find((l) => ids[l.name] === p.exerciseId)!
      const [w, r] = state.get(lib.name)!
      const n = p.sets ?? lib.sets
      const sets: SetEntry[] = Array.from({ length: n }, (_, k) => ({ weight: w, reps: Math.max(lib.repMin, r - (k === n - 1 ? 1 : 0)), type: 'normal', done: true }))
      // progress: +1 rep, or +weight when at top
      state.set(lib.name, r + 1 > lib.repMax ? [w + lib.weightStep, lib.repMin] : [w, r + 1])
      return { uid: uid(), exerciseId: p.exerciseId, repMin: lib.repMin, repMax: lib.repMax, restSec: lib.restSec, superset: p.superset, sets }
    })
    sessions.push({ status: 'done', startedAt, finishedAt: startedAt + 70 * 60000, programId, dayId: day.id, programName: program.name, dayName: day.name, exercises, notes: '', isDemo: true })
  }
  await db.sessions.bulkAdd(sessions)
  const bw = [76.2, 75.8, 75.9, 75.5, 75.4, 75.1, 75.3]
  await db.body.bulkAdd(bw.map((w, i) => {
    const d = new Date(now - (42 - i * 7) * 86400000)
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return { date, weight: w, waist: 80 - i * 0.2, isDemo: true }
  }))
}

export async function hasDemoData() {
  return (await db.programs.filter((p) => !!p.isDemo).count()) + (await db.sessions.filter((s) => !!s.isDemo).count()) > 0
}

export async function clearDemoData() {
  await db.transaction('rw', [db.programs, db.sessions, db.body], async () => {
    await db.programs.filter((p) => !!p.isDemo).delete()
    await db.sessions.filter((s) => !!s.isDemo).delete()
    await db.body.filter((b) => !!b.isDemo).delete()
  })
}
