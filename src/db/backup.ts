import { db } from './db'
import { getSettings, updateSettings } from './settings'
import type { Session } from './types'
import type { ImportPreview } from '../lib/importer'
import { toCSV } from '../lib/csv'
import { dayKey } from '../lib/dates'
import { MUSCLE_LABELS } from './types'

export const BACKUP_VERSION = 1

export function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export async function exportJSON() {
  const settings = await getSettings()
  const data = {
    app: 'gym-tracker',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    exercises: await db.exercises.toArray(),
    programs: await db.programs.toArray(),
    sessions: await db.sessions.toArray(),
    body: await db.body.toArray(),
    // the API key never leaves the device
    settings: { ...settings, ai: { ...settings.ai, apiKey: '' } },
  }
  download(`gym-backup-${dayKey(Date.now())}.json`, JSON.stringify(data), 'application/json')
  await updateSettings({ lastBackupAt: Date.now() })
}

export async function importJSON(text: string) {
  const data = JSON.parse(text)
  if (data?.app !== 'gym-tracker' || !Array.isArray(data.sessions)) throw new Error('Это не бэкап этого приложения')
  const current = await getSettings()
  await db.transaction('rw', [db.exercises, db.programs, db.sessions, db.body, db.kv], async () => {
    await Promise.all([db.exercises.clear(), db.programs.clear(), db.sessions.clear(), db.body.clear()])
    await db.exercises.bulkPut(data.exercises ?? [])
    await db.programs.bulkPut(data.programs ?? [])
    await db.sessions.bulkPut(data.sessions ?? [])
    await db.body.bulkPut(data.body ?? [])
    if (data.settings) {
      await db.kv.put({ key: 'settings', value: { ...data.settings, ai: { ...data.settings.ai, apiKey: current.ai.apiKey }, lastBackupAt: Date.now() } })
    }
    await db.kv.put({ key: 'seeded', value: true })
  })
}

export async function exportCSV() {
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id!, e]))
  const sessions = (await db.sessions.where('status').equals('done').sortBy('startedAt')) as Session[]
  const rows: unknown[][] = [['date', 'time', 'program', 'day', 'exercise', 'muscle', 'set', 'type', 'weight', 'reps', 'rpe']]
  for (const s of sessions) {
    const d = new Date(s.startedAt)
    for (const e of s.exercises) {
      const ex = exercises.get(e.exerciseId)
      e.sets.forEach((st, i) =>
        rows.push([dayKey(d), d.toTimeString().slice(0, 5), s.programName ?? '', s.dayName ?? '', ex?.name ?? '?', ex ? MUSCLE_LABELS[ex.muscle] : '', i + 1, st.type, st.weight, st.reps, st.rpe ?? '']),
      )
    }
  }
  download(`gym-sets-${dayKey(Date.now())}.csv`, '﻿' + toCSV(rows), 'text/csv')
}

/** Saves an import preview: creates missing exercises by name, then adds sessions. Returns number of sessions added. */
export async function saveImport(preview: ImportPreview): Promise<number> {
  return db.transaction('rw', [db.exercises, db.sessions], async () => {
    const all = await db.exercises.toArray()
    const byName = new Map(all.map((e) => [e.name.toLowerCase(), e.id!]))
    for (const name of preview.exerciseNames) {
      if (!byName.has(name.toLowerCase())) {
        const id = await db.exercises.add({ name, muscle: 'other', equipment: 'machine', notes: '', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 })
        byName.set(name.toLowerCase(), id)
      }
    }
    // skip workouts that already exist (same start time) so re-import is safe
    const existing = new Set((await db.sessions.toArray()).map((s) => s.startedAt))
    let added = 0
    for (const s of preview.sessions) {
      if (existing.has(s.startedAt)) continue
      await db.sessions.add({
        ...s,
        exercises: s.exercises.map((e, i) => ({ uid: `imp${i}`, exerciseId: byName.get(e.name.toLowerCase())!, repMin: 8, repMax: 12, restSec: 90, sets: e.sets })),
      })
      added++
    }
    return added
  })
}
