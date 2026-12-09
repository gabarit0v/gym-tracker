import { describe, expect, it } from 'vitest'
import { parseAnswer } from './ai'

describe('parseAnswer', () => {
  it('extracts the actions block', () => {
    const r = parseAnswer('Сделай так.\n```actions\n[{"type":"remove_exercise","program":"P","day":"D","exercise":"X"}]\n```')
    expect(r.text).toBe('Сделай так.')
    expect(r.actions?.[0].type).toBe('remove_exercise')
  })
  it('keeps text when JSON is broken', () => {
    const r = parseAnswer('ok ```actions\n[{oops```')
    expect(r.actions).toBeUndefined()
  })
})
