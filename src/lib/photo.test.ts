import { describe, expect, it } from 'vitest'
import { cropSquare, encode, fitSize, photoExt } from './photo'

describe('fitSize', () => {
  it('shrinks by the longest side and keeps proportions', () => {
    expect(fitSize(4032, 3024, 1080)).toEqual({ w: 1080, h: 810 })
    expect(fitSize(3024, 4032, 1080)).toEqual({ w: 810, h: 1080 })
  })
  it('does not enlarge small pictures and never gives zero', () => {
    expect(fitSize(300, 200, 1080)).toEqual({ w: 300, h: 200 })
    expect(fitSize(10000, 1, 1080)).toEqual({ w: 1080, h: 1 })
  })
})

it('cropSquare takes the middle', () => {
  expect(cropSquare(400, 300)).toEqual({ x: 50, y: 0, side: 300 })
  expect(cropSquare(300, 401)).toEqual({ x: 0, y: 50, side: 300 })
})

describe('encode', () => {
  it('uses WebP with quality 0.8 when the browser can', async () => {
    const asked: [string, number][] = []
    const p = await encode(async (type, q) => (asked.push([type, q]), new Blob(['x'], { type })))
    expect([p.type, photoExt(p), asked]).toEqual(['image/webp', 'webp', [['image/webp', 0.8]]])
  })
  it('falls back to JPEG when Safari silently returns PNG', async () => {
    const p = await encode(async (type) => new Blob(['x'], { type: type === 'image/webp' ? 'image/png' : type }))
    expect([p.type, photoExt(p)]).toEqual(['image/jpeg', 'jpg'])
  })
  it('says so when nothing works', async () => {
    await expect(encode(async () => null)).rejects.toThrow('Не удалось обработать фото')
  })
})
