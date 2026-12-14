import { expect, test } from 'vitest'
import { sketchLabelRuns, sketchLabelWidth } from './sketchLabel'

test('combining overlines become an overline run instead of a shifted combining mark', () => {
  const runs = sketchLabelRuns('x̄ = 100')
  expect(runs).toEqual([{ text: 'x', overline: true }, { text: ' = 100' }])
  expect(runs.some((run) => run.text.includes('\u0304'))).toBe(false)
  expect(sketchLabelRuns('\\bar{x} = 100')).toEqual(runs)
})

test('brace and parenthesis subscripts and superscripts become script runs', () => {
  expect(sketchLabelRuns('X_(n+1) (hits a floor)')).toEqual([
    { text: 'X' },
    { text: 'n+1', script: 'sub' },
    { text: ' (hits a floor)' },
  ])
  expect(sketchLabelRuns('t_{α/2}')).toEqual([{ text: 't' }, { text: 'α/2', script: 'sub' }])
  expect(sketchLabelRuns('x_i^2')).toEqual([
    { text: 'x' },
    { text: 'i', script: 'sub' },
    { text: '2', script: 'sup' },
  ])
})

test('width estimation counts rendered characters rather than markup', () => {
  expect(sketchLabelWidth('Point A')).toBeGreaterThan(30)
  expect(sketchLabelWidth('X_(n+1)')).toBe(sketchLabelWidth('X_{n+1}'))
  expect(sketchLabelWidth('X_(n+1)')).toBeLessThan(sketchLabelWidth('X_(n+1) extra'))
  expect(sketchLabelWidth('x̄ = 100')).toBeLessThan(sketchLabelWidth('x̄ = 1000'))
})
