import { expect, test } from 'vitest'
import { fitSketchLabelRuns, sketchLabelRuns, sketchLabelWidth } from './sketchLabel'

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

test('script markers inside words, backslash escapes, malformed groups, nested braces and empty input', () => {
  expect(sketchLabelRuns('file_name')).toEqual([{ text: 'file_name' }])
  expect(sketchLabelRuns('file\\_name')).toEqual([{ text: 'file_name' }])
  expect(sketchLabelRuns('X_{n+1')).toEqual([{ text: 'X_{n+1' }])
  expect(sketchLabelRuns('\\bar{X}_{n+1}')).toEqual([
    { text: 'X', overline: true },
    { text: 'n+1', script: 'sub' },
  ])
  expect(sketchLabelRuns('\\bar{X_{n+1}}')).toEqual([
    { text: 'X', overline: true },
    { text: 'n+1', script: 'sub', overline: true },
  ])
  expect(sketchLabelRuns('X_{a_{b}}')).toEqual([{ text: 'X' }, { text: 'ab', script: 'sub' }])
  expect(sketchLabelRuns('')).toEqual([])
})

test('simple $…$ math labels become readable runs rather than literal delimiters', () => {
  expect(sketchLabelRuns('$\\beta$')).toEqual([{ text: 'β' }])
  expect(sketchLabelRuns('$x^2 + \\alpha$')).toEqual([
    { text: 'x' },
    { text: '2', script: 'sup' },
    { text: ' + α' },
  ])
  expect(sketchLabelRuns('cost $5')).toEqual([{ text: 'cost $5' }])
})

test('width estimation counts rendered runs rather than markup or raw text length', () => {
  expect(sketchLabelWidth('Point A')).toBeGreaterThan(30)
  expect(sketchLabelWidth('X_(n+1)')).toBe(sketchLabelWidth('X_{n+1}'))
  expect(sketchLabelWidth('X_(n+1)')).toBeLessThan(sketchLabelWidth('X_(n+1) extra'))
  expect(sketchLabelWidth('x̄ = 100')).toBeLessThan(sketchLabelWidth('x̄ = 1000'))
  // Same rendered characters regardless of brace markup, and scripts take less width.
  expect(sketchLabelWidth('X_n')).toBe(sketchLabelWidth('X_{n}'))
  expect(sketchLabelWidth('X_n')).toBeLessThan(sketchLabelWidth('X_nn'))
  expect(sketchLabelWidth('x_i')).toBeLessThan(sketchLabelWidth('xii'))
  expect(sketchLabelWidth('')).toBe(24)
})

test('very long labels truncate with an ellipsis within the sheet width', () => {
  const full = 'A very long label '.repeat(20)
  const fitted = fitSketchLabelRuns(full, 192)
  expect(fitted.truncated).toBe(true)
  expect(fitted.width).toBeLessThanOrEqual(192)
  expect(fitted.runs.map((run) => run.text).join('')).toMatch(/…$/)
  expect(full.startsWith(fitted.runs.map((run) => run.text).join('').slice(0, -1))).toBe(true)
  const short = fitSketchLabelRuns('Point A', 192)
  expect(short.truncated).toBe(false)
})
