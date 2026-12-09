import { describe, expect, it } from 'vitest'
import { parseCSV } from './csv'
import { buildImport, detectPreset, parseDate } from './importer'

const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Push","6 Dec 2026, 18:05","6 Dec 2026, 19:40","","Bench Press (Barbell)",,"",0,"warmup",40,10,,,
"Push","6 Dec 2026, 18:05","6 Dec 2026, 19:40","","Bench Press (Barbell)",,"",1,"normal",75,10,,,8.5
"Push","6 Dec 2026, 18:05","6 Dec 2026, 19:40","","Lateral Raise (Dumbbell)",,"",0,"normal",10,"15",,,
"Pull","4 Dec 2026, 17:00","4 Dec 2026, 18:30","","Lat Pulldown (Cable)",,"",0,"normal",75,12,,,`

describe('importer', () => {
  it('parses dates', () => {
    expect(new Date(parseDate('6 Dec 2026, 18:05')).getHours()).toBe(18)
    expect(new Date(parseDate('06.12.2026 18:05')).getDate()).toBe(6)
    expect(new Date(parseDate('2026-12-06 18:05:00')).getMonth()).toBe(11)
  })
  it('detects Hevy and groups into workouts', () => {
    const rows = parseCSV(HEVY)
    const d = detectPreset(rows[0])
    expect(d?.preset.id).toBe('hevy')
    const r = buildImport(rows, d!.mapping)
    expect(r.sessions).toHaveLength(2)
    expect(r.sessions[0].dayName).toBe('Pull')
    const push = r.sessions[1]
    expect(push.exercises.map((e) => e.name)).toEqual(['Bench Press (Barbell)', 'Lateral Raise (Dumbbell)'])
    expect(push.exercises[0].sets[0].type).toBe('warmup')
    expect(push.exercises[0].sets[1].rpe).toBe(8.5)
    expect(r.exerciseNames).toHaveLength(3)
  })
  it('handles ; delimiter and quoted newlines', () => {
    expect(parseCSV('a;b\n"x\ny";2')).toEqual([['a', 'b'], ['x\ny', '2']])
  })
})
