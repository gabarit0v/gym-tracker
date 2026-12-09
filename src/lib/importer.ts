import type { BodyEntry, Session, SetEntry, SetType } from '../db/types'

/** Fields our importer understands. Every preset maps CSV headers to these. */
export const IMPORT_FIELDS = {
  date: 'Дата/время начала',
  end: 'Время окончания (необязательно)',
  workout: 'Название тренировки',
  exercise: 'Упражнение',
  weight: 'Вес (кг)',
  reps: 'Повторы',
  setType: 'Тип подхода (необязательно)',
  rpe: 'RPE (необязательно)',
  notes: 'Заметка (необязательно)',
} as const
export type ImportField = keyof typeof IMPORT_FIELDS
export type Mapping = Partial<Record<ImportField, string>>

export interface ImportPreset {
  id: string
  name: string
  /** Return a mapping if the headers look like this app's export */
  detect: (headers: string[]) => Mapping | null
}

const has = (headers: string[], ...names: string[]) => names.every((n) => headers.includes(n))

export const PRESETS: ImportPreset[] = [
  {
    id: 'hevy',
    name: 'Hevy',
    detect: (h) =>
      has(h, 'exercise_title', 'start_time', 'reps')
        ? { date: 'start_time', end: 'end_time', workout: 'title', exercise: 'exercise_title', weight: h.includes('weight_kg') ? 'weight_kg' : 'weight_lbs', reps: 'reps', setType: 'set_type', rpe: 'rpe', notes: 'exercise_notes' }
        : null,
  },
  {
    id: 'strong',
    name: 'Strong',
    detect: (h) =>
      has(h, 'Date', 'Exercise Name', 'Reps')
        ? { date: 'Date', workout: 'Workout Name', exercise: 'Exercise Name', weight: 'Weight', reps: 'Reps', rpe: 'RPE', notes: 'Notes' }
        : null,
  },
  {
    id: 'self',
    name: 'Этот трекер (CSV)',
    detect: (h) => (has(h, 'date', 'exercise', 'weight', 'reps') ? { date: 'date', workout: 'day', exercise: 'exercise', weight: 'weight', reps: 'reps', setType: 'type', rpe: 'rpe' } : null),
  },
]

export function detectPreset(headers: string[]): { preset: ImportPreset; mapping: Mapping } | null {
  for (const p of PRESETS) {
    const m = p.detect(headers)
    if (m) return { preset: p, mapping: m }
  }
  return null
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  янв: 0, фев: 1, мар: 2, апр: 3, мая: 4, май: 4, июн: 5, июл: 6, авг: 7, сен: 8, окт: 9, ноя: 10, дек: 11,
}

/** Parses "26 Mar 2024, 18:56", "2024-03-26 18:56:00", "26.03.2024 18:56", ISO. Returns ms or NaN. */
export function parseDate(raw: string): number {
  const s = raw.trim()
  let m = s.match(/^(\d{1,2})\s+([A-Za-zА-Яа-яё]{3,})\.?\s+(\d{4}),?\s*(\d{1,2}):(\d{2})/)
  if (m) {
    const mon = MONTHS[m[2].slice(0, 3).toLowerCase()]
    if (mon !== undefined) return new Date(+m[3], mon, +m[1], +m[4], +m[5]).getTime()
  }
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/)
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 12), +(m[5] ?? 0)).getTime()
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/)
  if (m && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 12), +(m[5] ?? 0)).getTime()
  return Date.parse(s)
}

const num = (v: string | undefined) => {
  if (v == null) return NaN
  const n = parseFloat(v.replace(',', '.').trim())
  return n
}

function setType(raw: string | undefined): SetType {
  const v = (raw ?? '').toLowerCase()
  if (v.startsWith('warm') || v.includes('размин')) return 'warmup'
  if (v.startsWith('drop') || v.includes('дроп')) return 'drop'
  return 'normal'
}

export type ImportSession = Omit<Session, 'exercises'> & {
  exercises: { name: string; notes?: string; sets: Session['exercises'][number]['sets'] }[]
}

/**
 * Hevy/Strong have no separate "warm-up" for people who log them as normal sets.
 * Leading sets that are clearly lighter than the top weight (<= 80%) are warm-ups.
 */
export function markWarmups(sets: SetEntry[]) {
  const max = Math.max(0, ...sets.filter((s) => s.type === 'normal').map((s) => s.weight))
  if (max <= 0) return
  const firstWork = sets.findIndex((s) => s.type === 'normal' && s.weight > max * 0.8)
  for (let i = 0; i < firstWork; i++) if (sets[i].type === 'normal') sets[i].type = 'warmup'
}

export interface ImportPreview {
  sessions: ImportSession[]
  exerciseNames: string[]
  skippedRows: number
}

/** Groups rows into workouts by (start date + workout title). Exercise ids are resolved later. */
export function buildImport(rows: string[][], mapping: Mapping, lbs = false, autoWarmup = false): ImportPreview {
  const [headers, ...data] = rows
  const col = (f: ImportField) => (mapping[f] ? headers.indexOf(mapping[f]!) : -1)
  const idx = Object.fromEntries((Object.keys(IMPORT_FIELDS) as ImportField[]).map((f) => [f, col(f)])) as Record<ImportField, number>
  const get = (r: string[], f: ImportField) => (idx[f] >= 0 ? r[idx[f]] : undefined)
  const groups = new Map<string, ImportSession>()
  const names = new Set<string>()
  let skipped = 0
  for (const r of data) {
    const dateRaw = get(r, 'date')
    const exName = get(r, 'exercise')?.trim()
    const ts = dateRaw ? parseDate(dateRaw) : NaN
    const reps = num(get(r, 'reps'))
    if (!exName || Number.isNaN(ts) || Number.isNaN(reps)) { skipped++; continue }
    let weight = num(get(r, 'weight'))
    if (Number.isNaN(weight)) weight = 0
    if (lbs) weight = Math.round(weight * 0.45359237 * 10) / 10
    const title = get(r, 'workout')?.trim() || 'Импорт'
    const key = `${ts}|${title}`
    let g = groups.get(key)
    if (!g) {
      const end = get(r, 'end') ? parseDate(get(r, 'end')!) : NaN
      g = { status: 'done', startedAt: ts, finishedAt: Number.isNaN(end) ? undefined : end, dayName: title, programName: 'Импорт', notes: '', exercises: [] }
      groups.set(key, g)
    }
    let ex = g.exercises[g.exercises.length - 1]
    if (!ex || ex.name !== exName) {
      ex = { name: exName, notes: get(r, 'notes') || undefined, sets: [] }
      g.exercises.push(ex)
    }
    const rpe = num(get(r, 'rpe'))
    ex.sets.push({ weight, reps, type: setType(get(r, 'setType')), done: true, rpe: Number.isNaN(rpe) ? null : rpe })
    names.add(exName)
  }
  if (autoWarmup) for (const g of groups.values()) for (const e of g.exercises) markWarmups(e.sets)
  return { sessions: [...groups.values()].sort((a, b) => a.startedAt - b.startedAt), exerciseNames: [...names], skippedRows: skipped }
}

const BODY_COLS: Record<string, keyof BodyEntry | ['avg', string, string]> = {
  weight_kg: 'weight',
  waist_cm: 'waist',
  chest_cm: 'chest',
  hips_cm: 'hips',
  neck_cm: 'neck',
}

export const isBodyCSV = (headers: string[]) => headers.includes('date') && headers.includes('weight_kg') && headers.includes('neck_cm')

/** Hevy "measurement_data.csv" -> body entries (one per day; the later row of a day wins). */
export function buildBodyImport(rows: string[][]): Omit<BodyEntry, 'id'>[] {
  const [headers, ...data] = rows
  const col = (n: string) => headers.indexOf(n)
  const byDay = new Map<string, Omit<BodyEntry, 'id'>>()
  const val = (r: string[], n: string) => {
    const i = col(n)
    const v = i >= 0 ? num(r[i]) : NaN
    return Number.isNaN(v) ? undefined : v
  }
  const avg = (a?: number, b?: number) => (a != null && b != null ? Math.round(((a + b) / 2) * 10) / 10 : (a ?? b))
  for (const r of data) {
    const ts = parseDate(r[col('date')] ?? '')
    if (Number.isNaN(ts)) continue
    const d = new Date(ts)
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const e: Omit<BodyEntry, 'id'> = { date }
    for (const [c, f] of Object.entries(BODY_COLS)) {
      const v = val(r, c)
      if (v != null && typeof f === 'string') (e as Record<string, unknown>)[f] = v
    }
    const arm = avg(val(r, 'left_bicep_cm'), val(r, 'right_bicep_cm'))
    const thigh = avg(val(r, 'left_thigh_cm'), val(r, 'right_thigh_cm'))
    if (arm != null) e.arm = arm
    if (thigh != null) e.thigh = thigh
    if (Object.keys(e).length > 1) byDay.set(date, { ...byDay.get(date), ...e })
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))
}
