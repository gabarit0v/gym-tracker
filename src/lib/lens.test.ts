import { describe, expect, it } from 'vitest'
import { nearest, springStep } from './lens'

describe('lens', () => {
  it('picks the closest item and never leaves the row', () => {
    expect([-0.7, 0.4, 0.6, 1.9, 5].map((x) => nearest(x, 3))).toEqual([0, 0, 1, 2, 2])
  })
  it('spring settles on the target with only a small overshoot', () => {
    let [x, v, max] = [0, 0, 0]
    for (let i = 0; i < 200; i++) {
      ;[x, v] = springStep(x, v, 1, 380, 30, 0.008)
      max = Math.max(max, x)
    }
    expect(x).toBeCloseTo(1, 3)
    expect(max).toBeLessThan(1.1)
  })
})
