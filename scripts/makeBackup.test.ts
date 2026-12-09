// One-off: converts Hevy CSV exports into a backup JSON the app can restore.
// Run: TZ=Europe/Kyiv HEVY_WORKOUTS=... HEVY_BODY=... OUT=... npx vitest run --config scripts/vitest.backup.config.ts
import { it } from 'vitest'
import fs from 'node:fs'
import { parseCSV } from '../src/lib/csv'
import { buildBodyImport, buildImport, detectPreset } from '../src/lib/importer'
import { guessExercise } from '../src/lib/exerciseGuess'

it('makes backup', () => {
  const rows = parseCSV(fs.readFileSync(process.env.HEVY_WORKOUTS!, 'utf8'))
  const d = detectPreset(rows[0])!
  const prev = buildImport(rows, d.mapping, false, true)
  const exercises = prev.exerciseNames.map((name, i) => {
    const reps = prev.sessions.flatMap((s) => s.exercises.filter((e) => e.name === name).map((e) => e.sets.filter((x) => x.type !== 'warmup').map((x) => x.reps)))
    return { id: i + 1, ...guessExercise(name, reps) }
  })
  const byName = new Map(exercises.map((e) => [e.name, e]))
  const sessions = prev.sessions.map((s, i) => ({
    ...s,
    id: i + 1,
    exercises: s.exercises.map((e, k) => {
      const c = byName.get(e.name)!
      return { uid: `imp${k}`, exerciseId: c.id, repMin: c.repMin, repMax: c.repMax, restSec: c.restSec, sets: e.sets }
    }),
  }))
  const body = process.env.HEVY_BODY ? buildBodyImport(parseCSV(fs.readFileSync(process.env.HEVY_BODY, 'utf8'))).map((b, i) => ({ id: i + 1, ...b })) : []
  const out = { app: 'gym-tracker', version: 1, exportedAt: new Date().toISOString(), exercises, programs: [], sessions, body }
  fs.writeFileSync(process.env.OUT!, JSON.stringify(out))
  const warm = sessions.flatMap((s) => s.exercises.flatMap((e) => e.sets)).filter((x) => x.type === 'warmup').length
  console.log(`sessions ${sessions.length}, exercises ${exercises.length}, body ${body.length}, warmups ${warm}, skipped ${prev.skippedRows}`)
  console.log(exercises.map((e) => `${e.name} | ${e.muscle} | ${e.equipment} | ${e.sets}x${e.repMin}-${e.repMax} step ${e.weightStep}`).join('\n'))
  console.log('first', new Date(sessions[0].startedAt).toString(), 'last', new Date(sessions.at(-1)!.startedAt).toString())
})
