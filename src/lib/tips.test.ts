import { describe, expect, it } from 'vitest'
import type { Exercise, Session, SessionExercise } from '../db/types'
import { aiReady } from './ai'
import { parseTips, tipItems, tipsRequest } from './tips'

const DAY = 86400000
const bench: Exercise = { id: 1, name: 'Жим лёжа', muscle: 'chest', equipment: 'barbell', notes: 'правое плечо', restSec: 150, sets: 2, repMin: 5, repMax: 7, weightStep: 2.5 }
const set = (weight: number, reps: number, type: 'normal' | 'warmup' = 'normal') => ({ weight, reps, type, done: true, rpe: null })
const ex = (sets: SessionExercise['sets'], uid = 'u1'): SessionExercise => ({ uid, exerciseId: 1, repMin: 5, repMax: 7, restSec: 150, hint: 'Добавьте по повтору', sets })
const now = Date.UTC(2026, 11, 20, 12)
const past: Session = { id: 1, status: 'done', startedAt: now - 4 * DAY, notes: '', exercises: [ex([set(40, 10, 'warmup'), set(80, 6), set(80, 6)])] }
const active: Session = { id: 2, status: 'active', startedAt: now, notes: '', exercises: [ex([set(80, 7), set(80, 7)])] }
const items = tipItems(active, active.exercises, new Map([[1, bench]]), [past])

describe('AI tips', () => {
  it('sends the plan, the calculation, the past and the note', () => {
    const t = tipsRequest(items)
    expect(t).toContain('1. Жим лёжа')
    expect(t).toContain('план сегодня: 80x7, 80x7')
    expect(t).toContain('4 дн. назад): 80x6, 80x6')
    expect(t).toContain('правое плечо')
    expect(t).not.toContain('40x10') // warm-up says nothing about progress
  })
  it('says so when the exercise is new, and skips deleted ones', () => {
    expect(tipItems(active, active.exercises, new Map([[1, bench]]), [])[0].text).toContain('впервые')
    expect(tipItems(active, active.exercises, new Map(), [past])).toEqual([])
  })
  it('reads the answer, also inside a code block', () => {
    const tip = 'В прошлый раз было 80 кг на 6 повторов, сегодня добавьте по одному.'
    expect(parseTips('```json\n[{"n":1,"tip":"' + tip + '"}]\n```', items).get('u1')).toBe(tip)
  })
  it('throws away invented weights, wrong numbers and broken answers', () => {
    expect(parseTips('[{"n":1,"tip":"Поставьте сегодня сразу 95 кг и работайте."}]', items).size).toBe(0)
    expect(parseTips('[{"n":1,"tip":"Затем прибавьте 2,5 кг и вернитесь к 5 повторам."}]', items).size).toBe(1)
    expect(parseTips('[{"n":7,"tip":"Совет к чужому упражнению здесь."}, null, {"n":1}]', items).size).toBe(0)
    expect(parseTips('Извините, не могу ответить', items).size).toBe(0)
    expect(parseTips('{"n":1}', items).size).toBe(0)
  })
  it('works only with an AI that is set up', () => {
    const ai = { provider: 'gemini' as const, apiKey: '', model: 'm' }
    expect(aiReady(ai, 'owner')).toBe(false)
    expect(aiReady({ ...ai, apiKey: 'k' }, null)).toBe(true)
    expect(aiReady({ ...ai, provider: 'cloud' }, 'owner')).toBe(true)
    expect(aiReady({ ...ai, provider: 'cloud' }, 'member')).toBe(false)
  })
})
