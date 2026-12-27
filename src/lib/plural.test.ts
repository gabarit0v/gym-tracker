import { expect, it } from 'vitest'
import { plural } from './plural'

it('picks the Russian plural form', () => {
  const f = (n: number) => plural(n, 'неделя', 'недели', 'недель')
  expect([1, 21, 101].map(f)).toEqual(['неделя', 'неделя', 'неделя'])
  expect([2, 4, 33].map(f)).toEqual(['недели', 'недели', 'недели'])
  expect([0, 5, 11, 12, 14, 111].map(f)).toEqual(Array(6).fill('недель'))
})
