import { expect, test } from 'vitest'
import { holdBackSpoilers } from '../src/app'
import { activity, blankWork, explanation, type TeacherReply } from '../src/contracts'
import { answerKeys, findSpoiler } from '../src/teaching-tools'

// Synthetic two-sample problem where a worked example reaches the learner's own step 2 answer.
const problem = activity.parse({
  kind: 'steps',
  title: 'Two independent normal processes',
  steps: [
    { ask: 'Find $\\mu_D$.', why: '$90-83=7$.', check: { value: 7 } },
    { ask: 'Find $\\sigma_D$.', why: '$\\sqrt{12}$.', check: { value: 3.4641, tolerance: 0.002 } },
    { ask: 'Find $P(D>4)$.', why: 'Standardize.', check: { value: 0.5432, tolerance: 0.002 } },
  ],
})

test('the two-sample case: a worked example reaching the step 2 answer is held', () => {
  const reply: TeacherReply = {
    text: 'Start with the walkthrough.',
    tool: problem,
    walkthrough: {
      title: 'An analogous pair',
      steps: [
        { how: 'The mean difference is $20-14=6$.', why: 'Means subtract.' },
        { how: 'Then $\\sigma_D=\\sqrt{27/9+81/9}=\\sqrt{12} \\approx 3.4641$.', why: 'Variances add.' },
        { how: 'Standardize with $z=(4-6)/3.5$.', why: 'Use the normal table.' },
      ],
    },
  }
  const { reply: out, held } = holdBackSpoilers(reply, undefined)
  expect(held).toBe(true)
  expect(out.walkthrough?.steps.map((s) => !!s.held)).toEqual([false, true, true])
  expect(out.text).toBe(reply.text)
})

test('a hint containing 3.46 is redacted with ▢ and keeps the original in spoiler', () => {
  const board = { tool: problem, work: { ...blankWork, index: 1 } }
  const text = 'Add $48/16 + 81/9$ and take the root: about 3.46.'
  const { reply, held } = holdBackSpoilers({ text }, board)
  expect(held).toBe(true)
  expect(reply.text).toBe('Add $48/16 + 81/9$ and take the root: about ▢.')
  expect(reply.spoiler).toBe(text)
})

test('"Step 2", "n_1 = 16" and a key of 7 are not held', () => {
  const board = { tool: problem, work: blankWork }
  const text = 'In Step 2 use $n_1 = 16$. The mean is 7.'
  expect(holdBackSpoilers({ text }, board)).toEqual({ reply: { text }, held: false })
  expect(answerKeys(problem, 0).map((k) => k.step)).toEqual([1, 2])
})

test('\\frac{8}{3} matches key 2.6667 with tolerance 0.001', () => {
  const keys = [{ step: 0, value: 2.6667, tolerance: 0.001 }]
  expect(findSpoiler('So $x=\\frac{8}{3}$ here.', keys)).toHaveLength(1)
  expect(findSpoiler('So $x=8/3$ here.', keys)).toHaveLength(1)
  expect(findSpoiler('So $x=\\sqrt{7}$ here.', keys)).toHaveLength(0)
})

test('a revealed board is not checked', () => {
  const board = { tool: problem, work: { ...blankWork, index: 1, shown: true } }
  expect(holdBackSpoilers({ text: 'It is 3.4641.' }, board).held).toBe(false)
})

test("checkpoint feedback on step 2 may mention step 2's value but not step 3's", () => {
  const board = { tool: problem, work: { ...blankWork, index: 1 } }
  expect(holdBackSpoilers({ text: 'Yes, 3.4641 is right.' }, board, 1).held).toBe(false)
  expect(holdBackSpoilers({ text: 'Next you get 0.543.' }, board, 1).held).toBe(true)
})

test('a demonstration that contains the answer is dropped', () => {
  const board = { tool: problem, work: { ...blankWork, index: 1 } }
  const { reply } = holdBackSpoilers(
    {
      text: 'Try this.',
      explanation: {
        version: 1,
        kind: 'demonstrate',
        label: 'Example',
        tool: { kind: 'steps', title: 'Same numbers', steps: [{ ask: 'Root of 12?', why: 'It is 3.464.' }] },
      },
    },
    board,
  )
  expect(reply.explanation).toBeUndefined()
  expect(reply.visualUnavailable).toBe(true)
})

test('canvas coordinates in a demonstration are not mistaken for an answer', () => {
  const keyed = activity.parse({
    kind: 'steps',
    title: 'Counting',
    steps: [{ ask: 'How many?', why: 'Count them.', check: { value: 240 } }],
  })
  const canvas = {
    kind: 'canvas',
    version: 1,
    title: 'A shape',
    control: { label: 'Size', min: 0, max: 1, start: 0.5, step: 0.1 },
    blocks: [{ kind: 'sketch', label: 'Ring', marks: [{ kind: 'ring', x: 240, y: 130, radius: 54, color: 'gold', label: 'Window' }] }],
  }
  const demo = explanation.parse({ version: 1, kind: 'demonstrate', label: 'Example', tool: canvas })
  const { reply, held } = holdBackSpoilers(
    { text: 'Look.', explanation: demo },
    { tool: keyed, work: blankWork },
  )
  expect(held).toBe(false)
  expect(reply.explanation?.kind).toBe('demonstrate')
})

test('a thousands-separated or exponent form of a hidden number is found', () => {
  const keys = [{ step: 0, value: 12500, tolerance: 1e-9 * 12500 }]
  expect(findSpoiler('The total is 12,500 units', keys)).toHaveLength(1)
  expect(findSpoiler('about 1.25e4 in all', keys)).toHaveLength(1)
  expect(findSpoiler('The total is 12,400 units', keys)).toEqual([])
  const small = [{ step: 0, value: 1.2e-3, tolerance: 1e-12 }]
  expect(findSpoiler('roughly 1.2e-3', small)).toHaveLength(1)
})

test('a hidden number inside a comma-joined list is still found', () => {
  const keys = [{ step: 0, value: 100, tolerance: 1e-7 }]
  expect(findSpoiler('Values 5,100,200 appear', keys)).toHaveLength(1)
  expect(findSpoiler('the point (2,100)', keys)).toHaveLength(1)
})

test('a tiny key is not matched by unrelated prose numbers', () => {
  expect(findSpoiler('about 1/3 of cases', [{ step: 0, value: 1e-7, tolerance: 1e-9 }])).toEqual([])
})
