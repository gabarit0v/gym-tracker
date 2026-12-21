import { db } from '../db/db'
import type { AiSettings, Equipment, Exercise, MuscleGroup, Program } from '../db/types'
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from '../db/types'
import { exerciseHistory, isWorking, personalRecords } from './stats'
import { nextInRotation } from './rotation'
import { DAY, dayKey } from './dates'
import { uid } from './id'

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  actions?: AiAction[]
  applied?: boolean
}

/** Program changes the assistant may propose. Applied only after the user taps "Apply". */
export type AiAction =
  | { type: 'create_exercise'; name: string; muscle?: string; equipment?: string; sets?: number; repMin?: number; repMax?: number; restSec?: number; weightStep?: number; notes?: string }
  | { type: 'set_params'; program: string; day: string; exercise: string; sets?: number; repMin?: number; repMax?: number; restSec?: number }
  | { type: 'add_exercise'; program: string; day: string; exercise: string; sets?: number; repMin?: number; repMax?: number; restSec?: number }
  | { type: 'remove_exercise'; program: string; day: string; exercise: string }
  | { type: 'replace_exercise'; program: string; day: string; exercise: string; with: string }

export class AiError extends Error {
  kind: 'nokey' | 'auth' | 'rate' | 'network' | 'other'
  constructor(kind: AiError['kind'], msg: string) {
    super(msg)
    this.kind = kind
  }
}

const SYSTEM = `Ты — тренер-помощник внутри личного приложения для учёта тренировок. Отвечай по-русски, коротко и по делу, как опытный тренер.

ТВОЯ ОБЛАСТЬ: только анализ тренировочной программы и помощь, связанная с ней: что делать сегодня, почему стоит прогресс, баланс нагрузки, подбор и замена упражнений, подходы и повторы, отдых, разгрузка, добавление упражнения в программу или в библиотеку.
Если вопрос вне этой области (погода, код, политика, общие темы и т.п.), вежливо откажи одной фразой и предложи вопрос по тренировкам. Не давай медицинских диагнозов: при боли и травмах советуй обратиться к врачу.

Ниже контекст: программы, библиотека упражнений, сводка тренировок за ~8 недель, рекорды, вес тела. Опирайся на эти данные, не выдумывай цифры.
Прогрессия у пользователя двойная: сначала добавляет повторы до верха диапазона, потом вес.

Если предлагаешь ИЗМЕНИТЬ программу или добавить упражнение в библиотеку, в самом конце ответа добавь блок:
\`\`\`actions
[{"type":"create_exercise","name":"...","muscle":"chest","equipment":"machine","sets":3,"repMin":8,"repMax":12,"restSec":90,"weightStep":2.5,"notes":""},
 {"type":"set_params","program":"...","day":"...","exercise":"...","sets":3,"repMin":8,"repMax":12,"restSec":90},
 {"type":"add_exercise","program":"...","day":"...","exercise":"...","sets":3,"repMin":10,"repMax":15},
 {"type":"remove_exercise","program":"...","day":"...","exercise":"..."},
 {"type":"replace_exercise","program":"...","day":"...","exercise":"старое","with":"новое"}]
\`\`\`
create_exercise нужен, если упражнения нет в библиотеке из контекста: создай его перед add_exercise/replace_exercise. muscle: chest, back, shoulders, biceps, triceps, forearms, quads, hamstrings, glutes, calves, abs, other. equipment: barbell, dumbbell, machine, cable, bodyweight.
Названия программ, дней и упражнений пиши точно как в контексте. Изменения применятся только после нажатия «Применить», а новое упражнение будет создано только у этого пользователя.`

export async function buildContext(): Promise<string> {
  const [programs, exercisesArr, allSessions, body] = await Promise.all([
    db.programs.orderBy('order').toArray(),
    db.exercises.toArray(),
    db.sessions.where('status').equals('done').toArray(),
    db.body.orderBy('date').toArray(),
  ])
  const ex = new Map(exercisesArr.map((e) => [e.id!, e]))
  const name = (id: number) => ex.get(id)?.name ?? '?'
  const lines: string[] = [`Сегодня: ${dayKey(Date.now())}`]

  lines.push(`\n## Библиотека упражнений (${exercisesArr.length})`)
  lines.push(exercisesArr.map((e) => `${e.name} [${e.muscle}, ${e.equipment}, ${e.sets}x${e.repMin}-${e.repMax}]`).join('; '))

  lines.push('\n## Программы')
  for (const p of programs) {
    lines.push(`### ${p.name}${p.inRotation ? '' : ' (вне ротации)'}`)
    for (const d of p.days) {
      const items = d.exercises.map((pe) => {
        const e = ex.get(pe.exerciseId)
        return `${name(pe.exerciseId)} ${pe.sets ?? e?.sets}x${pe.repMin ?? e?.repMin}-${pe.repMax ?? e?.repMax}${pe.superset ? ` [суперсет ${pe.superset}]` : ''}${pe.dropset ? ' [+дроп]' : ''}`
      })
      lines.push(`- ${d.name}: ${items.join('; ') || 'пусто'}`)
    }
  }
  const next = nextInRotation(programs, allSessions)
  if (next) lines.push(`Следующая по ротации: ${next.programName} / ${next.dayName}`)

  const since = Date.now() - 56 * DAY
  const recent = allSessions.filter((s) => s.startedAt >= since).sort((a, b) => a.startedAt - b.startedAt)
  lines.push(`\n## Тренировки за 8 недель (${recent.length})`)
  for (const s of recent) {
    const parts = s.exercises.map((e) => {
      const sets = e.sets.filter(isWorking)
      return `${name(e.exerciseId)} ${sets.map((x) => `${x.weight}x${x.reps}${x.rpe ? '@' + x.rpe : ''}`).join(',')}`
    })
    lines.push(`- ${dayKey(s.startedAt)} ${s.dayName ?? ''}: ${parts.join('; ')}${s.notes ? ` | заметка: ${s.notes.slice(0, 120)}` : ''}`)
  }

  lines.push('\n## Лучшее по упражнениям (вес / оценка 1ПМ / тренировок всего)')
  for (const e of exercisesArr) {
    const h = exerciseHistory(allSessions, e.id!)
    if (!h.length) continue
    lines.push(`- ${e.name} (${MUSCLE_LABELS[e.muscle]}): ${Math.max(...h.map((x) => x.bestWeight))} / ${Math.max(...h.map((x) => x.e1rm))} / ${h.length}${e.notes ? ` | заметка: ${e.notes}` : ''}`)
  }

  const prs = personalRecords(allSessions).slice(0, 10)
  if (prs.length) {
    lines.push('\n## Последние рекорды')
    for (const p of prs) lines.push(`- ${dayKey(p.date)} ${name(p.exerciseId)}: ${p.kind} ${p.weight}x${p.reps}`)
  }

  const bw = body.filter((b) => b.weight != null).slice(-8)
  if (bw.length) lines.push(`\n## Вес тела\n${bw.map((b) => `${b.date}: ${b.weight}`).join(', ')}`)
  return lines.join('\n')
}

export async function callModel(ai: AiSettings, history: ChatMessage[], context: string): Promise<string> {
  if (!ai.apiKey.trim()) throw new AiError('nokey', 'Не задан API-ключ. Добавь его в Настройках → ИИ.')
  const system = `${SYSTEM}\n\n# КОНТЕКСТ\n${context}`
  const msgs = history.slice(-12)
  let res: Response
  try {
    if (ai.provider === 'gemini') {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ai.model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.apiKey.trim() },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: msgs.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] })),
        }),
      })
    } else {
      res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.apiKey.trim()}`, 'X-Title': 'Gym Tracker' },
        body: JSON.stringify({
          model: ai.model,
          messages: [{ role: 'system', content: system }, ...msgs.map((m) => ({ role: m.role, content: m.text }))],
        }),
      })
    }
  } catch {
    throw new AiError('network', 'Нет связи с сервером ИИ. Проверь интернет.')
  }
  if (res.status === 401 || res.status === 403) throw new AiError('auth', 'Ключ не подошёл (401/403). Проверь ключ в Настройках.')
  if (res.status === 429) throw new AiError('rate', 'Лимит бесплатных запросов исчерпан (429). Подожди минуту или до завтра, либо смени модель.')
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = json?.error?.message ?? res.statusText
    throw new AiError('other', `Ошибка ${res.status}: ${msg}`)
  }
  const text =
    ai.provider === 'gemini'
      ? json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('')
      : json?.choices?.[0]?.message?.content
  if (!text) throw new AiError('other', 'Модель вернула пустой ответ. Попробуй ещё раз.')
  return text
}

/** Splits the model answer into text and the optional ```actions JSON block. */
export function parseAnswer(raw: string): { text: string; actions?: AiAction[] } {
  const m = raw.match(/```(?:actions|json)\s*([\s\S]*?)```/)
  if (!m) return { text: raw.trim() }
  try {
    const parsed = JSON.parse(m[1])
    const arr = (Array.isArray(parsed) ? parsed : parsed?.actions) as AiAction[]
    if (!Array.isArray(arr) || !arr.every((a) => a && typeof a.type === 'string')) return { text: raw.trim() }
    return { text: raw.replace(m[0], '').trim(), actions: arr }
  } catch {
    return { text: raw.trim() }
  }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function describeAction(a: AiAction): string {
  const params = a.type !== 'create_exercise' && ('sets' in a || 'repMin' in a) ? ` ${'sets' in a && a.sets ? a.sets + 'x' : ''}${'repMin' in a && a.repMin ? a.repMin : ''}${'repMax' in a && a.repMax ? '–' + a.repMax : ''}` : ''
  switch (a.type) {
    case 'create_exercise': return `Новое упражнение: ${a.name}${a.muscle ? ` (${a.muscle})` : ''}`
    case 'set_params': return `${a.day}: ${a.exercise} →${params}${a.restSec ? `, отдых ${a.restSec}с` : ''}`
    case 'add_exercise': return `${a.day}: + ${a.exercise}${params}`
    case 'remove_exercise': return `${a.day}: − ${a.exercise}`
    case 'replace_exercise': return `${a.day}: ${a.exercise} → ${a.with}`
  }
}

async function findOrCreateExercise(name: string, all: Exercise[]): Promise<number> {
  const found = all.find((e) => same(e.name, name))
  if (found) return found.id!
  const id = await db.exercises.add({ name: name.trim(), muscle: 'other', equipment: 'machine', notes: '', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 })
  all.push({ id, name, muscle: 'other', equipment: 'machine', notes: '', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 })
  return id
}

/** Applies actions to programs. Returns a list of problems (empty = all applied). */
export async function applyActions(actions: AiAction[]): Promise<string[]> {
  const problems: string[] = []
  const programs = await db.programs.toArray()
  const exercises = await db.exercises.toArray()
  const touched = new Set<Program>()
  for (const a of actions) {
    if (a.type === 'create_exercise') {
      const name = String(a.name ?? '').trim()
      if (!name) continue
      if (exercises.some((e) => same(e.name, name))) continue // already exists
      const num = (v: unknown, d: number, min: number, max: number) => (typeof v === 'number' && v >= min && v <= max ? v : d)
      const repMin = num(a.repMin, 8, 1, 50)
      const card: Omit<Exercise, 'id'> = {
        name,
        muscle: (a.muscle && a.muscle in MUSCLE_LABELS ? a.muscle : 'other') as MuscleGroup,
        equipment: (a.equipment && a.equipment in EQUIPMENT_LABELS ? a.equipment : 'machine') as Equipment,
        notes: typeof a.notes === 'string' ? a.notes.slice(0, 200) : '',
        sets: num(a.sets, 3, 1, 10),
        repMin,
        repMax: Math.max(repMin, num(a.repMax, 12, 1, 60)),
        restSec: num(a.restSec, 90, 0, 600),
        weightStep: num(a.weightStep, 2.5, 0.25, 50),
      }
      const id = await db.exercises.add(card)
      exercises.push({ ...card, id })
      continue
    }
    const p = programs.find((x) => same(x.name, a.program)) ?? (programs.length === 1 ? programs[0] : undefined)
    const d = p?.days.find((x) => same(x.name, a.day))
    if (!p || !d) {
      problems.push(`Не нашёл «${a.program} / ${a.day}»`)
      continue
    }
    const exId = exercises.find((e) => same(e.name, a.exercise))?.id
    const idx = d.exercises.findIndex((pe) => pe.exerciseId === exId)
    const params = (x: { sets?: number; repMin?: number; repMax?: number; restSec?: number }) =>
      Object.fromEntries(Object.entries({ sets: x.sets, repMin: x.repMin, repMax: x.repMax, restSec: x.restSec }).filter(([, v]) => typeof v === 'number'))
    if (a.type === 'add_exercise') {
      d.exercises.push({ uid: uid(), exerciseId: await findOrCreateExercise(a.exercise, exercises), ...params(a) })
    } else if (idx < 0) {
      problems.push(`В «${d.name}» нет «${a.exercise}»`)
      continue
    } else if (a.type === 'set_params') {
      d.exercises[idx] = { ...d.exercises[idx], ...params(a) }
    } else if (a.type === 'remove_exercise') {
      d.exercises.splice(idx, 1)
    } else if (a.type === 'replace_exercise') {
      d.exercises[idx] = { ...d.exercises[idx], exerciseId: await findOrCreateExercise(a.with, exercises) }
    }
    touched.add(p)
  }
  await db.programs.bulkPut([...touched])
  return problems
}
