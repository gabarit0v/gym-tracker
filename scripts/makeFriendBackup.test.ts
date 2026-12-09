// One-off: builds a backup JSON that contains only programs (+ their exercises), no history.
// Run: OUT=... npx vitest run --config scripts/vitest.friend.config.ts
import { it } from 'vitest'
import fs from 'node:fs'
import type { Equipment, MuscleGroup } from '../src/db/types'

type Item = [name: string, sets: number, repMin: number, repMax: number, superset?: string]
const EX: Record<string, [MuscleGroup, Equipment, string?]> = {
  'Жим лёжа (Штанга)': ['chest', 'barbell'],
  'Жим гантелей на наклонной скамье': ['chest', 'dumbbell'],
  'Бабочка (Тренажёр)': ['chest', 'machine'],
  'Отведение плеча в блоке': ['shoulders', 'cable'],
  'Отведение плеча в тренажёре': ['shoulders', 'machine'],
  'Трицепс из-за головы (Блок)': ['triceps', 'cable'],
  'Трицепс в блоке с манжетой одной рукой': ['triceps', 'cable'],
  'Вертикальная тяга (Блок)': ['back', 'cable'],
  'Тяга Т-грифа с упором в грудь': ['back', 'barbell'],
  'Горизонтальная тяга узким хватом (Блок)': ['back', 'cable'],
  'Пуловер': ['back', 'cable'],
  'Шраги в смите': ['back', 'machine'],
  'Сгибание со штангой': ['biceps', 'barbell'],
  'Сгибание рук с канатом (Блок)': ['biceps', 'cable'],
  'Присед в гаке': ['quads', 'machine'],
  'Мёртвая тяга': ['hamstrings', 'barbell'],
  'Разгибание ног (Тренажёр)': ['quads', 'machine', 'До отказа: верх диапазона без лимита.'],
  'Сгибание ног (Тренажёр)': ['hamstrings', 'machine'],
  'Сведение ног (Тренажёр)': ['glutes', 'machine'],
  'Подъём на икры': ['calves', 'machine'],
  'Тяга одной рукой с упором в грудь': ['back', 'dumbbell'],
  'Жим на плечи': ['shoulders', 'dumbbell'],
  'Скамья Скотта': ['biceps', 'machine'],
  'Жим ногами (Тренажёр)': ['quads', 'machine'],
}
const PROGRAMS: { name: string; items: Item[] }[] = [
  { name: 'Push', items: [['Жим лёжа (Штанга)', 3, 6, 6], ['Жим гантелей на наклонной скамье', 3, 8, 10], ['Бабочка (Тренажёр)', 2, 10, 12], ['Отведение плеча в блоке', 3, 10, 12], ['Отведение плеча в тренажёре', 2, 10, 10], ['Трицепс из-за головы (Блок)', 3, 10, 12], ['Трицепс в блоке с манжетой одной рукой', 3, 12, 12]] },
  { name: 'Pull', items: [['Вертикальная тяга (Блок)', 3, 10, 10], ['Тяга Т-грифа с упором в грудь', 3, 8, 10], ['Горизонтальная тяга узким хватом (Блок)', 2, 10, 10], ['Пуловер', 2, 10, 12], ['Шраги в смите', 2, 10, 12], ['Сгибание со штангой', 3, 8, 10], ['Сгибание рук с канатом (Блок)', 3, 12, 12]] },
  { name: 'Ноги 1', items: [['Присед в гаке', 2, 8, 10], ['Мёртвая тяга', 2, 8, 10], ['Разгибание ног (Тренажёр)', 3, 12, 20], ['Сгибание ног (Тренажёр)', 3, 8, 10], ['Сведение ног (Тренажёр)', 3, 12, 15], ['Подъём на икры', 4, 12, 12]] },
  { name: 'Upper', items: [['Жим гантелей на наклонной скамье', 3, 8, 10], ['Бабочка (Тренажёр)', 2, 10, 12], ['Тяга одной рукой с упором в грудь', 3, 10, 10], ['Пуловер', 2, 10, 12], ['Отведение плеча в блоке', 2, 12, 12], ['Жим на плечи', 2, 8, 10], ['Скамья Скотта', 3, 8, 10], ['Трицепс в блоке с манжетой одной рукой', 3, 12, 12]] },
  { name: 'Ноги 2', items: [['Жим ногами (Тренажёр)', 2, 8, 8], ['Разгибание ног (Тренажёр)', 3, 12, 20], ['Мёртвая тяга', 2, 8, 10], ['Сгибание ног (Тренажёр)', 3, 8, 10], ['Сведение ног (Тренажёр)', 3, 12, 15], ['Подъём на икры', 4, 12, 12]] },
]

it('makes friend backup', () => {
  const exercises: Record<string, unknown>[] = []
  const idOf = new Map<string, number>()
  const programs = PROGRAMS.map((p, i) => ({
    id: i + 1,
    name: p.name,
    order: i,
    inRotation: true,
    days: [
      {
        id: `d${i + 1}`,
        name: p.name,
        exercises: p.items.map(([name, sets, repMin, repMax, superset], k) => {
          const def = EX[name]
          if (!def) throw new Error(`no definition: ${name}`)
          if (!idOf.has(name)) {
            const [muscle, equipment, notes] = def
            idOf.set(name, exercises.length + 1)
            exercises.push({
              id: exercises.length + 1, name, muscle, equipment, notes: notes ?? '', sets, repMin, repMax,
              restSec: equipment === 'barbell' ? 150 : 90,
              weightStep: equipment === 'dumbbell' ? 2 : equipment === 'machine' ? 5 : 2.5,
            })
          }
          return { uid: `p${i + 1}e${k + 1}`, exerciseId: idOf.get(name), sets, repMin, repMax, ...(superset ? { superset } : {}) }
        }),
      },
    ],
  }))
  fs.writeFileSync(process.env.OUT!, JSON.stringify({ app: 'gym-tracker', version: 1, exportedAt: new Date().toISOString(), exercises, programs, sessions: [], body: [] }))
  console.log(`programs ${programs.length}, exercises ${exercises.length}`)
})
