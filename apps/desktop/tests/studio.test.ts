import { test, expect } from 'vitest'
import { distribution, trajectory, parseLesson, newSubject, shareFocus } from '../src/app'
import { activity } from '../src/contracts'

test('shading and simulated trajectories agree with known solutions', () => {
  expect(distribution('normal', 50, 10, 60).area).toBeCloseTo(0.8413447, 5)
  expect(distribution('binomial', 10, 0.5, 3).area).toBeCloseTo(0.171875)
  expect(distribution('poisson', 2, 0, 0).area).toBeCloseTo(Math.exp(-2))
  expect(distribution('exponential', 2, 0, 0.5).area).toBeCloseTo(1 - Math.exp(-1))
  expect(trajectory(-2, 6, 1, 1)).toBeCloseTo(3 - 2 * Math.exp(-2))
  expect(trajectory(0, 2, 1, 1)).toBe(3)
})
test('a question at step one never shares a later reveal or an old conversation', () => {
  const s = newSubject('math', 'STAT 100', 'Final', '')
  const lesson = activity.parse({
    kind: 'steps',
    title: 'Solve',
    steps: [
      { ask: 'First?', why: 'hidden' },
      { ask: 'later', why: 'answer' },
    ],
  })
  const focus = JSON.stringify(shareFocus(lesson, s.threads[0]!.entries[0]!.work))
  expect(focus).toContain('First?')
  expect(focus).not.toMatch(/hidden|later|answer/)
})
test('teaching suggestions are bounded data, with a text fallback', () => {
  const text = 'Try a substitution.'
  expect(parseLesson(JSON.stringify({ text, tool: { kind: 'script', source: 'run()' } }))).toEqual({ text })
  expect(parseLesson('Plain reply')).toEqual({ text: 'Plain reply' })
  expect(
    activity.safeParse({ kind: 'quiz', title: 'Pick', choices: ['a', 'b'], answer: 'c', why: 'why' }).success,
  ).toBe(false)
  expect(activity.safeParse({ kind: 'plot', title: 'Area', family: 'normal', a: 0, b: 0, x: 1 }).success).toBe(
    false,
  )
})
test('sampling mean tails and preserving separate step answers', async () => {
  const { plotValues, navigateWork } = await import('../src/app')
  const settings = activity.parse({
    kind: 'plot',
    title: 'Sampling',
    family: 'normal',
    a: 50,
    b: 10,
    x: 54,
    sample: 25,
    tail: 'right',
  })
  if (settings.kind !== 'plot') throw Error()
  const first = { index: 0, input: 'Idea one', shown: true }
  const plot = plotValues(settings, first)
  expect(plot.area).toBeCloseTo(0.02275, 5)
  expect(plot.spread).toBe(2)
  const second = navigateWork(first, 1)
  expect(second.input).toBe('')
  expect(navigateWork({ ...second, input: 'Idea two' }, 0)).toMatchObject(first)
})

test('a reply with stray closing brackets after one complete object keeps its teaching; broken JSON is never shown as text', () => {
  const reply = { text: 'Same height at every moment.', walkthrough: { title: 'Two motions', steps: [{ how: 'Gravity acts down. {Not a brace}', why: 'Only vertical.' }] } }
  // Claude Sonnet through Antigravity sometimes closes one object too many.
  expect(parseLesson(JSON.stringify(reply) + '}')).toEqual(parseLesson(JSON.stringify(reply)))
  expect(parseLesson('```json\n' + JSON.stringify(reply) + '}}\n```').text).toBe(reply.text)
  // Anything else after the object, or an object that never closes, is not a usable reply.
  expect(() => parseLesson(JSON.stringify(reply) + ' {"text":"second"}')).toThrow()
  expect(() => parseLesson('{"text":"cut off mid')).toThrow()
  expect(() => parseLesson('```json\n{"text": broken}\n```')).toThrow()
  expect(parseLesson('Plain reply with {braces} inside.')).toEqual({ text: 'Plain reply with {braces} inside.' })
})
