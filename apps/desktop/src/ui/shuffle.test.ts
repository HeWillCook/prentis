import { expect, test } from 'vitest'
import { seededShuffle } from './shuffle'

test('the same seed keeps the same order, and the right answer does not stay first', () => {
  const choices = ['right', 'b', 'c']
  expect(seededShuffle(choices, 'beat:0:1')).toEqual(seededShuffle(choices, 'beat:0:1'))
  expect([...seededShuffle(choices, 'x')].sort()).toEqual([...choices].sort())
  const firsts = Array.from({ length: 60 }, (_, i) => seededShuffle(choices, 'seed' + i)[0])
  const share = firsts.filter((c) => c === 'right').length / firsts.length
  expect(share).toBeGreaterThan(0.15)
  expect(share).toBeLessThan(0.55)
})

import { readingOrder } from './BeatView'
import type { BeatBlock } from '../contracts'

test('a stage reads its explanation first, after any opening note', () => {
  const kinds = (ks: string[]) => ks.map((kind) => ({ kind })) as unknown as BeatBlock[]
  expect(readingOrder(kinds(['bars', 'formula', 'explain', 'checkpoint']))).toEqual([2, 0, 1, 3])
  expect(readingOrder(kinds(['note', 'bars', 'explain']))).toEqual([0, 2, 1])
  expect(readingOrder(kinds(['explain', 'bars']))).toEqual([0, 1])
  expect(readingOrder(kinds(['bars', 'checkpoint']))).toEqual([0, 1])
})
