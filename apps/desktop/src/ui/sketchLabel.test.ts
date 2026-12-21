import { expect, test } from 'vitest'
import {
  fitSketchLabelRuns,
  planSketchLabel,
  sketchLabelRuns,
  sketchLabelWidth,
  SKETCH_LABEL_LINE_HEIGHT,
  SKETCH_LABEL_MAX_TEXT_WIDTH,
} from './sketchLabel'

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
  // Malformed braces degrade cleanly instead of leaking raw brace syntax.
  expect(sketchLabelRuns('X_{n+1')).toEqual([{ text: 'X' }, { text: 'n+1', script: 'sub' }])
  expect(sketchLabelRuns('X_(n+1')).toEqual([{ text: 'X' }, { text: 'n+1', script: 'sub' }])
  expect(sketchLabelRuns('{a')).toEqual([{ text: 'a' }])
  expect(sketchLabelRuns('a}')).toEqual([{ text: 'a' }])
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

test('underscore before a digit run is a subscript while underscores inside words stay literal', () => {
  expect(sketchLabelRuns('X_12')).toEqual([{ text: 'X' }, { text: '12', script: 'sub' }])
  expect(sketchLabelRuns('X_{12}')).toEqual([{ text: 'X' }, { text: '12', script: 'sub' }])
  expect(sketchLabelRuns('file_name')).toEqual([{ text: 'file_name' }])
  expect(sketchLabelRuns('snake_case_2')).toEqual([
    { text: 'snake_case' },
    { text: '2', script: 'sub' },
  ])
})

test('common accents, bold and unbraced commands parse without raw LaTeX syntax', () => {
  expect(sketchLabelRuns('$\\hat{p}$')).toEqual([{ text: 'p\u0302' }])
  expect(sketchLabelRuns('$\\tilde{p}$')).toEqual([{ text: 'p\u0303' }])
  expect(sketchLabelRuns('$\\vec{v}$')).toEqual([{ text: 'v\u20d7' }])
  expect(sketchLabelRuns('$\\mathbf{x}$')).toEqual([{ text: 'x', bold: true }])
  expect(sketchLabelRuns('\\bar x')).toEqual([{ text: 'x', overline: true }])
  expect(sketchLabelRuns('\\bar{x')).toEqual([{ text: 'x', overline: true }])
  expect(sketchLabelRuns('$\\hat{p}$')[0]!.text).not.toMatch(/[\\{}]/)
})

test('unknown commands and malformed braces degrade to readable text with no raw syntax', () => {
  for (const input of ['$\\wibble$', '$\\wibble{x}$', '\\bar{x', 'X_{n+1', 'a {b} c', '$\\frac{a}{b$']) {
    const text = sketchLabelRuns(input)
      .map((run) => run.text)
      .join('')
    expect(text, input).not.toMatch(/[\\{}]/)
    expect(text.length, input).toBeGreaterThan(0)
  }
  expect(sketchLabelRuns('\\wibble{x}').map((run) => run.text).join('')).toBe('x')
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

test('real caption labels measure accurately and callouts wrap to a second line before truncating', () => {
  const ci = '95% CI for μ (shrinks toward 0)'
  const pi = '95% PI for X_(n+1) (hits a floor)'
  // At fontSize 12 the fixed callout cap cuts both labels mid-word.
  const cappedCi = fitSketchLabelRuns(ci, SKETCH_LABEL_MAX_TEXT_WIDTH, 12)
  expect(cappedCi.truncated).toBe(true)
  expect(cappedCi.runs.map((run) => run.text).join('')).toBe('95% CI for μ (shrinks towar…')
  const cappedPi = fitSketchLabelRuns(pi, SKETCH_LABEL_MAX_TEXT_WIDTH, 12)
  expect(cappedPi.truncated).toBe(true)
  expect(cappedPi.runs.map((run) => run.text).join('')).toMatch(/\(hits a floo…$/)

  // With the room a centred 480-wide sheet actually provides, both captions fit whole.
  for (const [label, width] of [
    [ci, 210.8],
    [pi, 198.288],
  ] as const) {
    const plan = planSketchLabel(label, 468, 12)
    expect(plan.truncated).toBe(false)
    expect(plan.lines).toEqual([label])
    expect(plan.width).toBeCloseTo(width, 2)
  }

  // A callout that would be cut wraps onto a second line at word boundaries.
  const wrapped = planSketchLabel(pi, SKETCH_LABEL_MAX_TEXT_WIDTH, 12, { wrap: true })
  expect(wrapped.truncated).toBe(false)
  expect(wrapped.lines).toHaveLength(2)
  expect(wrapped.lines.join(' ')).toBe(pi)
  expect(wrapped.width).toBeLessThanOrEqual(SKETCH_LABEL_MAX_TEXT_WIDTH)
  expect(wrapped.fitted.every((line) => !line.truncated && line.width <= SKETCH_LABEL_MAX_TEXT_WIDTH)).toBe(true)

  // A caption never wraps; when it truly does not fit it truncates with an ellipsis.
  expect(planSketchLabel(pi, SKETCH_LABEL_MAX_TEXT_WIDTH, 12).truncated).toBe(true)

  // Too long even for two lines falls back to the single-line ellipsis.
  const long = 'A very long label '.repeat(20)
  const fallback = planSketchLabel(long, SKETCH_LABEL_MAX_TEXT_WIDTH, 12, { wrap: true })
  expect(fallback.truncated).toBe(true)
  expect(fallback.lines).toHaveLength(1)
  expect(fallback.fitted[0]!.runs.map((run) => run.text).join('')).toMatch(/…$/)
})

test('callout wrapping keeps scripts intact within each line', () => {
  const label = '95% PI for X_(n+1) (hits a floor)'
  const wrapped = planSketchLabel(label, SKETCH_LABEL_MAX_TEXT_WIDTH, 12, { wrap: true })
  expect(wrapped.truncated).toBe(false)
  expect(wrapped.lines.some((line) => line.includes('X_(n+1)'))).toBe(true)
  const scripts = wrapped.fitted.flatMap((line) => line.runs.filter((run) => run.script === 'sub').map((run) => run.text))
  expect(scripts).toEqual(['n+1'])
})

test('narrow callouts balance the break across two lines instead of orphaning the last word', () => {
  expect(SKETCH_LABEL_LINE_HEIGHT).toBeGreaterThanOrEqual(16)
  const cases = [
    ['95% CI for μ (shrinks toward 0)', ['95% CI for μ', '(shrinks toward 0)']],
    ['95% PI for X_(n+1) (hits a floor)', ['95% PI for X_(n+1)', '(hits a floor)']],
  ] as const
  for (const [label, expected] of cases) {
    const plan = planSketchLabel(label, SKETCH_LABEL_MAX_TEXT_WIDTH, 12, { wrap: true })
    expect(plan.truncated).toBe(false)
    expect(plan.lines).toEqual(expected)
    expect(plan.lines.join(' ')).toBe(label)
    expect(plan.fitted).toHaveLength(2)
    for (const line of plan.fitted) {
      expect(line.truncated).toBe(false)
      expect(line.width).toBeLessThanOrEqual(SKETCH_LABEL_MAX_TEXT_WIDTH)
      expect(line.width).toBeGreaterThan(60)
    }
    expect(plan.lines.every((line) => line.trim().split(/\s+/).length > 1)).toBe(true)
  }
  const label = '95% PI for X_(n+1) (hits a floor)'
  const scripts = planSketchLabel(label, SKETCH_LABEL_MAX_TEXT_WIDTH, 12, { wrap: true })
    .fitted.flatMap((line) => line.runs.filter((run) => run.script === 'sub').map((run) => run.text))
  expect(scripts).toEqual(['n+1'])
})

test('a label needing a third line falls back to a single truncated line', () => {
  const label = 'one two three four five six seven eight nine ten eleven twelve'
  const plan = planSketchLabel(label, 100, 12, { wrap: true })
  expect(plan.truncated).toBe(true)
  expect(plan.lines).toHaveLength(1)
  expect(plan.fitted).toHaveLength(1)
  expect(plan.fitted[0]!.runs.map((run) => run.text).join('')).toMatch(/…$/)
})
