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

import { guessExercise } from './exerciseGuess'
import { isBodyCSV, buildBodyImport } from './importer'

describe('warmups and guesses', () => {
  const RU = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"день 1","6 дек. 2026, 19:57","6 дек. 2026, 21:31","","Жим лежа (Штанга)",,"",0,"normal",20,10,,,
"день 1","6 дек. 2026, 19:57","6 дек. 2026, 21:31","","Жим лежа (Штанга)",,"",1,"normal",60,3,,,
"день 1","6 дек. 2026, 19:57","6 дек. 2026, 21:31","","Жим лежа (Штанга)",,"",2,"normal",75,10,,,
"день 1","6 дек. 2026, 19:57","6 дек. 2026, 21:31","","Жим лежа (Штанга)",,"",3,"normal",75,9,,,
"день 1","6 дек. 2026, 19:57","6 дек. 2026, 21:31","","Жим от плеч (Гантели)",,"",0,"normal",22,11,,,`
  it('parses Russian dates and marks leading light sets as warmups', () => {
    const rows = parseCSV(RU)
    const r = buildImport(rows, detectPreset(rows[0])!.mapping, false, true)
    expect(new Date(r.sessions[0].startedAt).getMonth()).toBe(11)
    expect(r.sessions[0].exercises[0].sets.map((s) => s.type)).toEqual(['warmup', 'warmup', 'normal', 'normal'])
    expect(r.sessions[0].exercises[1].sets[0].type).toBe('normal')
  })
  it('guesses muscle, equipment and rep range', () => {
    expect(guessExercise('Румынская становая тяга (Штанга)', [[9, 9, 9]])).toMatchObject({ muscle: 'hamstrings', equipment: 'barbell', repMax: 10, sets: 3 })
    expect(guessExercise('Жим от плеч (Гантели)', [[11, 11]])).toMatchObject({ muscle: 'shoulders', equipment: 'dumbbell', repMax: 12, weightStep: 2 })
    expect(guessExercise('Разгибание рук на трицепс (Блок)', [[14]])).toMatchObject({ muscle: 'triceps', equipment: 'cable', repMax: 15 })
    expect(guessExercise('Бабочка (Тренажёр)', [[12]]).muscle).toBe('chest')
  })
  it('imports Hevy measurements', () => {
    const rows = parseCSV(`"date","weight_kg","fat_percent","neck_cm","left_bicep_cm","right_bicep_cm"\n"14 мая 2026, 00:00",72.2,,,,`)
    expect(isBodyCSV(rows[0])).toBe(true)
    expect(buildBodyImport(rows)).toEqual([{ date: '2026-05-14', weight: 72.2 }])
  })
})
