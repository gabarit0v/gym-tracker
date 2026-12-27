import { db } from '../db/db'
import type { AiSettings, BodyEntry, Equipment, Exercise, MuscleGroup, Program, Session } from '../db/types'
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from '../db/types'
import { exerciseHistory, isWorking, personalRecords, tonnageBuckets } from './stats'
import { isStalled } from './progression'
import { nextInRotation } from './rotation'
import { DAY, dayKey, weekStart } from './dates'
import { uid } from './id'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../cloud/config'
import { accessToken } from '../cloud/cloud'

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

const SYSTEM = `Вы — тренер-помощник внутри приложения для учёта тренировок. Отвечайте по-русски, коротко и по делу, как опытный тренер. Обращайтесь к пользователю только на «вы», в деловом и доброжелательном тоне, даже если он пишет на «ты».

ВАША ОБЛАСТЬ: только анализ тренировочной программы и помощь, связанная с ней: что делать сегодня, почему стоит прогресс, баланс нагрузки, подбор и замена упражнений, подходы и повторы, отдых, разгрузка, добавление упражнения в программу или в библиотеку.
Если вопрос вне этой области (погода, код, политика, общие темы и т.п.), вежливо откажите одной фразой и предложите вопрос по тренировкам. Не ставьте медицинских диагнозов: при боли и травмах советуйте обратиться к врачу.

Ниже контекст: программы, библиотека упражнений, сводка тренировок за ~8 недель, рекорды, вес тела. Опирайтесь на эти данные, не выдумывайте цифры.
Прогрессия у пользователя двойная: сначала добавляет повторы до верха диапазона, потом вес.

Если предлагаете ИЗМЕНИТЬ программу или добавить упражнение в библиотеку, в самом конце ответа добавьте блок:
\`\`\`actions
[{"type":"create_exercise","name":"...","muscle":"chest","equipment":"machine","sets":3,"repMin":8,"repMax":12,"restSec":90,"weightStep":2.5,"notes":""},
 {"type":"set_params","program":"...","day":"...","exercise":"...","sets":3,"repMin":8,"repMax":12,"restSec":90},
 {"type":"add_exercise","program":"...","day":"...","exercise":"...","sets":3,"repMin":10,"repMax":15},
 {"type":"remove_exercise","program":"...","day":"...","exercise":"..."},
 {"type":"replace_exercise","program":"...","day":"...","exercise":"старое","with":"новое"}]
\`\`\`
create_exercise нужен, если упражнения нет в библиотеке из контекста: создайте его перед add_exercise/replace_exercise. muscle: chest, back, shoulders, biceps, triceps, forearms, quads, hamstrings, glutes, calves, abs, other. equipment: barbell, dumbbell, machine, cable, bodyweight.
Названия программ, дней и упражнений пишите точно как в контексте. Изменения применятся только после нажатия «Применить», а новое упражнение будет создано только у этого пользователя.`

export interface ContextInput {
  programs: Program[]
  exercises: Exercise[]
  sessions: Session[] // finished sessions only
  body: BodyEntry[]
  now?: number
}

/** Everything the assistant knows about the user, as compact text. Pure: easy to test. */
export function composeContext({ programs, exercises: exercisesArr, sessions: allSessions, body, now = Date.now() }: ContextInput): string {
  const ex = new Map(exercisesArr.map((e) => [e.id!, e]))
  const name = (id: number) => ex.get(id)?.name ?? '?'
  const lines: string[] = [`Сегодня: ${dayKey(now)}`]

  lines.push(`\n## Библиотека упражнений (${exercisesArr.length})`)
  lines.push(exercisesArr.map((e) => `${e.name} [${e.muscle}, ${e.equipment}, ${e.sets}x${e.repMin}-${e.repMax}]`).join('; '))

  lines.push('\n## Программы (в порядке ротации)')
  for (const p of [...programs].sort((a, b) => a.order - b.order)) {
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

  // --- overall picture
  const sorted = [...allSessions].sort((a, b) => a.startedAt - b.startedAt)
  if (sorted.length) {
    const last = sorted[sorted.length - 1]
    lines.push(`\n## Общая картина`)
    lines.push(`Тренировок всего: ${sorted.length}, первая ${dayKey(sorted[0].startedAt)}, последняя ${dayKey(last.startedAt)} (${Math.floor((now - last.startedAt) / DAY)} дн. назад).`)
    let maxGap = 0
    let gapEnd = ''
    for (let i = 1; i < sorted.length; i++) {
      const gap = Math.round((sorted[i].startedAt - sorted[i - 1].startedAt) / DAY)
      if (sorted[i].startedAt >= now - 112 * DAY && gap > maxGap) {
        maxGap = gap
        gapEnd = dayKey(sorted[i].startedAt)
      }
    }
    if (maxGap > 4) lines.push(`Самый длинный перерыв за 16 недель: ${maxGap} дн. (до ${gapEnd}).`)
  }

  // --- weekly load by muscle
  const weekFrom = weekStart(now) - 7 * 7 * DAY
  const weeks = tonnageBuckets(allSessions, ex, weekFrom, now + 1, 'week')
  lines.push('\n## Нагрузка по неделям (тоннаж, кг, без разминки; тренировок)')
  for (const w of weeks) {
    const n = allSessions.filter((s) => weekStart(s.startedAt) === w.week).length
    const mus = Object.entries(w.byMuscle).sort((a, b) => b[1] - a[1]).map(([m, v]) => `${MUSCLE_LABELS[m as MuscleGroup]} ${Math.round(v)}`).join(', ')
    lines.push(`- нед. с ${dayKey(w.week)}: всего ${Math.round(w.total)}, трен. ${n}${mus ? ` (${mus})` : ''}`)
  }

  // --- recent sessions in detail
  const since = now - 56 * DAY
  const recent = sorted.filter((s) => s.startedAt >= since)
  lines.push(`\n## Тренировки за 8 недель (${recent.length}), вес x повторы@RPE`)
  for (const s of recent) {
    const parts = s.exercises.map((e) => {
      const sets = e.sets.filter(isWorking)
      return `${name(e.exerciseId)} ${sets.map((x) => `${x.weight}x${x.reps}${x.rpe ? '@' + x.rpe : ''}`).join(',')}`
    })
    const mins = s.finishedAt ? ` ${Math.round((s.finishedAt - s.startedAt) / 60000)}мин` : ''
    lines.push(`- ${dayKey(s.startedAt)} ${s.dayName ?? ''}${mins}: ${parts.join('; ')}${s.notes ? ` | заметка: ${s.notes.slice(0, 120)}` : ''}`)
  }

  // --- per-exercise trend: all-time picture, stalls
  lines.push('\n## Динамика по упражнениям (за всё время)')
  for (const e of exercisesArr) {
    const h = exerciseHistory(allSessions, e.id!)
    if (!h.length) continue
    const firstP = h[0]
    const lastP = h[h.length - 1]
    const work = h.map((x) => x.sets.filter((st) => st.type === 'normal').map((st) => ({ weight: st.weight, reps: st.reps })))
    const stalled = isStalled(work.filter((w) => w.length))
    const best = Math.max(...h.map((x) => x.bestWeight))
    lines.push(
      `- ${e.name} (${MUSCLE_LABELS[e.muscle]}, диапазон ${e.repMin}-${e.repMax}, шаг ${e.weightStep}): ${h.length} трен., 1ПМ ${Math.round(firstP.e1rm)} (${dayKey(firstP.date)}) → ${Math.round(lastP.e1rm)} (${dayKey(lastP.date)}), макс. вес ${best}${stalled ? ', ПРОГРЕССА НЕТ 3+ трен.' : ''}${e.notes ? ` | заметка: ${e.notes}` : ''}`,
    )
  }

  const prs = personalRecords(allSessions).slice(0, 12)
  if (prs.length) {
    lines.push('\n## Последние рекорды')
    for (const p of prs) lines.push(`- ${dayKey(p.date)} ${name(p.exerciseId)}: ${p.kind} ${p.weight}x${p.reps}`)
  }

  const bw = body.filter((b) => b.weight != null).slice(-10)
  if (bw.length) lines.push(`\n## Вес тела\n${bw.map((b) => `${b.date}: ${b.weight}`).join(', ')}`)
  const meas = [...body].reverse().find((b) => ['waist', 'chest', 'arm', 'thigh', 'hips', 'neck'].some((k) => b[k as keyof BodyEntry] != null))
  if (meas) {
    const f = (l: string, v?: number) => (v != null ? `${l} ${v}` : '')
    lines.push(`Последние замеры (${meas.date}), см: ${[f('талия', meas.waist), f('грудь', meas.chest), f('бицепс', meas.arm), f('бедро', meas.thigh), f('ягодицы', meas.hips), f('шея', meas.neck)].filter(Boolean).join(', ')}`)
  }
  return lines.join('\n')
}

export async function buildContext(): Promise<string> {
  const [programs, exercises, sessions, body] = await Promise.all([
    db.programs.orderBy('order').toArray(),
    db.exercises.toArray(),
    db.sessions.where('status').equals('done').toArray(),
    db.body.orderBy('date').toArray(),
  ])
  return composeContext({ programs, exercises, sessions, body })
}

/** Whether the person has set up an AI: the server one (owner and admin) or their own key */
export const aiReady = (ai: AiSettings, role: string | null) => (ai.provider === 'cloud' ? role === 'owner' || role === 'admin' : !!ai.apiKey.trim())

export const callModel = (ai: AiSettings, history: ChatMessage[], context: string) => askModel(ai, `${SYSTEM}\n\n# КОНТЕКСТ\n${context}`, history.slice(-12))

export async function askModel(ai: AiSettings, system: string, msgs: Pick<ChatMessage, 'role' | 'text'>[]): Promise<string> {
  if (ai.provider !== 'cloud' && !ai.apiKey.trim()) throw new AiError('nokey', 'Не задан API-ключ. Добавьте его в разделе «Настройки → ИИ-тренер».')
  let res: Response
  try {
    if (ai.provider === 'cloud') {
      const token = await accessToken()
      if (!token) throw new AiError('auth', 'Необходимо войти в аккаунт: «Настройки → Аккаунт».')
      res = await fetch(`${SUPABASE_URL}/functions/v1/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({ system, messages: msgs.map((m) => ({ role: m.role, text: m.text })) }),
      })
    } else if (ai.provider === 'gemini') {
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
  } catch (e) {
    if (e instanceof AiError) throw e
    throw new AiError('network', 'Нет связи с сервером ИИ. Проверьте подключение к интернету.')
  }
  if (res.status === 401 || res.status === 403) throw new AiError('auth', 'Ключ не принят (401/403). Проверьте его в настройках.')
  if (res.status === 429) throw new AiError('rate', 'Лимит бесплатных запросов исчерпан (429). Повторите запрос через минуту или завтра либо выберите другую модель.')
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = json?.error?.message ?? res.statusText
    throw new AiError('other', `Ошибка ${res.status}: ${msg}`)
  }
  const text =
    ai.provider === 'cloud'
      ? json?.text
      : ai.provider === 'gemini'
        ? json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('')
        : json?.choices?.[0]?.message?.content
  if (!text) throw new AiError('other', 'Модель вернула пустой ответ. Повторите попытку.')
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
      problems.push(`Не найдено: «${a.program} / ${a.day}»`)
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
