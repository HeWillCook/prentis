import { expect, test } from 'vitest'
import {
  changeMain,
  finishLesson,
  lessonContext,
  localEntry,
  mainThread,
  newSubject,
  parseLesson,
  starter,
} from '../src/app'
import { subject, type Share, type Subject } from '../src/contracts'

const compare = { version: 1, kind: 'compare', label: 'Keep the mean fixed', sample: 100 }
function example() {
  const data = newSubject('math', 'Statistics')
  const item = localEntry(starter(false)[0])
  item.work = { ...item.work, params: [55, 8, 57], sample: 25, tail: 'right' }
  return changeMain(data, { entries: [item], draft: 'Why is it narrower?' })
}
function answer(sent: Subject, explanation: unknown, live = sent, extra = {}) {
  const reply = parseLesson(JSON.stringify({ text: 'Notice the width.', explanation, ...extra }))
  const share: Share = {
    ...lessonContext(sent, 1),
    id: sent.id,
    revision: 1,
    refs: [],
    install: 'local',
    model: 'gemini-4-neon-medium',
  }
  return finishLesson(sent, live, reply, share)
}

test('comparison uses edited settings and survives reopening without moving the learner', () => {
  const sent = example()
  const result = subject.parse(answer(sent, compare))
  expect(mainThread(result)).toMatchObject({ current: 0, activeHelp: 1 })
  expect(mainThread(result).entries[0]).toEqual(mainThread(sent).entries[0])
  expect(JSON.parse(lessonContext(result, 2).focus)).toMatchObject({
    parameters: [55, 8, 57],
    sample: 25,
    explanation: { kind: 'compare', sample: 100 },
  })
  const closed = changeMain(result, { activeHelp: undefined })
  expect(lessonContext(closed, 2).focus).not.toContain('explanation')
  const late = mainThread(answer(result, { ...compare, sample: 49 }, closed))
  expect(late.activeHelp).toBeUndefined()
  expect(late.entries[2]?.help).toBeDefined()
  expect(late.entries[2]?.sentWork).toContain('normal')
})

test('a temporary exercise can be refined without exposing answers, work or hidden steps', () => {
  const data = example()
  const demo = { version: 1, kind: 'demonstrate', label: 'A smaller problem', tool: starter(false)[1] }
  const result = subject.parse(answer(data, demo))
  const entry = mainThread(result).entries[1]!
  entry.work.input = 'private attempt'
  const { focus } = lessonContext(result, 2)
  expect(focus).toContain('What is the standard error?')
  expect(focus).not.toMatch(/private attempt|3\/6|critical value/)
  const revised = answer(result, { version: 1, kind: 'point', target: 'sample', label: 'Look at n' })
  expect(mainThread(revised)).toMatchObject({ activeHelp: 2, current: 0 })
  expect(mainThread(revised).entries[1]?.work.input).toBe('private attempt')
  expect(lessonContext(revised, 3).focus).toContain('Look at n')
})

test('bad or conflicting actions leave text, keep the exercise and flag unavailable visuals', () => {
  const data = example()
  for (const [action, extra] of [
    [{ ...compare, sample: 0 }, {}],
    [{ ...compare, version: 2 }, {}],
    [{ ...compare, initial: 4 }, {}],
    [{ ...compare, sample: 25 }, {}],
    [{ version: 1, kind: 'point', target: 'initial', label: 'Bad target' }, {}],
    [compare, { tool: starter(true)[0] }],
    [compare, { plan: {} }],
  ] as const) {
    const thread = mainThread(answer(data, action, data, extra))
    expect(thread.current).toBe(0)
    expect(thread.entries[1]).toMatchObject({ text: 'Notice the width.', visualUnavailable: true })
    expect(thread.entries[1]?.help).toBeUndefined()
  }
})

test('common axes show half the width and opposite slopes', async () => {
  const { comparison } = await import('../src/teaching-tools')
  const { series } = comparison({ kind: 'normal', mean: 50, sd: 10, sample: 25 }, 100)
  expect(series[0].spread).toBe(2)
  expect(series[1].spread).toBe(1)
  expect(series[1].points[100]!.y).toBeCloseTo(2 * series[0].points[100]!.y)
  const ode = comparison({ kind: 'ode', a: -2, b: 6, initial: 1 }, 5)
  expect(ode.series.map((s) => s.slope)).toEqual([4, -4])
})

test('keep the revealed step alongside a demonstration and exclude any unselected excerpt', () => {
  const data = example()
  const step = localEntry(starter(true)[0])
  step.work = { ...step.work, input: 'private', shown: true }
  mainThread(data).entries = [step]
  const sent = answer(data, {
    version: 1,
    kind: 'point',
    target: 'step',
    label: 'Check both halves of the product',
  })
  const focus = JSON.parse(lessonContext(sent, 2).focus)
  expect(focus.revealedExplanation).toContain('We need')
  expect(focus.explanation.kind).toBe('point')
  const entry = mainThread(sent).entries[1]!
  entry.refs = [{ id: 'worksheet', page: 2 }]
  expect(lessonContext(sent, 2).focus).not.toContain('Check both halves of the product')
  expect(lessonContext(sent, 2, entry.refs).focus).toContain('Check both halves of the product')
  expect(lessonContext(sent, 2).focus).not.toMatch(/private|Integrate both sides/)
})

test('an edited demonstration keeps the old revision and a late response stays off the board', () => {
  const first = answer(example(), compare)
  const thread = mainThread(first)
  const live = changeMain(first, {
    entries: thread.entries.map((e) => (e.help ? { ...e, help: { ...e.help, variation: 64 } } : e)),
    nextDraft: 'Still typing',
  })
  const revised = answer(first, { ...compare, sample: 49 }, live)
  expect(mainThread(revised)).toMatchObject({ activeHelp: 1, draft: 'Still typing' })
  expect(mainThread(revised).entries[2]?.sentWork).toBeTruthy()
  expect(JSON.parse(lessonContext(revised, 3).focus).explanation.sample).toBe(64)
  expect(
    subject.safeParse(
      changeMain(revised, {
        entries: mainThread(revised).entries.map((e) => (e.help ? { ...e, help: { ...e.help, at: 99 } } : e)),
      }),
    ).success,
  ).toBe(false)
})

test('removing one of two files excludes help grounded in the previous library', () => {
  const data = example()
  data.sources = ['first', 'second'].map((id) => ({
    id,
    name: id,
    disk: { path: id, size: 10, stamp: 'version' },
  }))
  const result = answer(data, compare)
  expect(JSON.parse(lessonContext(result, 2).focus).explanation.kind).toBe('compare')
  result.sources.shift()
  expect(JSON.parse(lessonContext(result, 2).focus).explanation).toBeUndefined()
})

test('teacher canvas is bounded, composable, safe to restore and hides unattempted checks', async () => {
  const { impulse, sampling, checkpoint } = await import('../src/app')
  const { activity, blankWork } = await import('../src/contracts')
  const { calculate, pulse } = await import('../src/teaching-tools')
  expect(calculate(['t', 't', '*', 2, '+'], 3)).toBe(11)
  expect(calculate([1, 0, '/'], 3)).toBeUndefined()
  expect(calculate([-1, 'sqrt'], 3)).toBeUndefined()
  for (const width of [1, 0.5, 0.25, 0.125]) {
    const model = pulse(1, width)
    expect(model.width * model.height).toBe(1)
  }
  for (const tool of [impulse, sampling]) {
    expect(activity.parse(tool)).toEqual(tool)
    const data = example()
    const result = subject.parse(
      answer(data, { kind: 'demonstrate', version: 1, label: 'Move the slider', tool }),
    )
    const live = mainThread(result).entries[1]!
    live.work = { ...blankWork, value: 0.5, input: 'not shared' }
    const focus = JSON.parse(lessonContext(subject.parse(result), 2).focus)
    expect(focus.explanation.tool.value).toBe(0.5)
    expect(JSON.stringify(focus)).not.toMatch(/not shared|why|hint|check"/)
    expect(checkpoint(tool, live.work, 'example').focus).not.toContain('not shared')
    live.work.value = 500
    expect(subject.safeParse(result).success).toBe(false)
  }
  for (const formula of [['eval'], ['t', '+'], [1, 2], [], ['x', 'x', '*', ...Array(50).fill('sin')]]) {
    expect(activity.safeParse({ ...sampling, blocks: [{ ...sampling.blocks[1], formula }] }).success).toBe(
      false,
    )
  }
  for (const control of [{ min: 0 }, { min: -1 }, { step: 0 }, { step: 0.00001 }, { start: 300 }]) {
    expect(activity.safeParse({ ...impulse, control: { ...impulse.control, ...control } }).success).toBe(
      false,
    )
  }
})

test('an explicit check never navigates, changes a draft, or applies a late pointer', async () => {
  const { checkpoint } = await import('../src/app')
  const original = example()
  const current = mainThread(original).entries[0]!
  const request = checkpoint(current.tool!, current.work, 'exercise')
  const share: Share = {
    ...lessonContext(original, 1),
    check: request.check,
    focus: request.focus,
    id: original.id,
    revision: 1,
    refs: [],
    install: 'local',
    model: 'gemini-4-neon-medium',
  }
  const latest = changeMain(original, {
    draft: 'unrelated new draft',
    nextDraft: 'second draft',
    entries: [{ ...current, work: { ...current.work, sample: 45 } }],
  })
  const result = finishLesson(
    original,
    latest,
    { text: 'Old hint.', explanation: { version: 1, kind: 'point', target: 'sample', label: 'Here' } },
    share,
  )
  expect(mainThread(result)).toMatchObject({
    draft: 'unrelated new draft',
    nextDraft: 'second draft',
    current: 0,
  })
  expect(mainThread(result).activeHelp).toBeUndefined()
  expect(mainThread(result).entries[1]?.question).toBe(request.check)
  expect(mainThread(result).entries[1]?.sentWork).toBeTruthy()
})

test('every example offered in the teaching instructions is accepted by the actual activity parser', async () => {
  const prompt = (await import('../src-tauri/src/lesson.txt?raw')).default
  const { activity } = await import('../src/contracts')
  const tools = prompt
    .split('\n')
    .filter((line) => line.startsWith('{"kind":'))
    .map((line) => JSON.parse(line.split(' (')[0]!))
  const canvas = tools.find((t) => t.kind === 'canvas')
  expect(activity.parse(canvas)).toMatchObject({ kind: 'canvas' })
  const [curve, value, bars] = tools.filter((t) => ['curve', 'value', 'bars'].includes(t.kind))
  expect(activity.parse({ ...canvas, blocks: [curve, value, bars] }).kind).toBe('canvas')
  for (const tool of tools.filter((t) => !['curve', 'value', 'bars'].includes(t.kind))) {
    expect(activity.safeParse(tool).success).toBe(true)
  }
})

test('a wrong exponent gets a local sign hint, equivalent notation works and unfamiliar algebra stays unjudged', async () => {
  const { localCheck } = await import('../src/teaching-tools')
  const { blankWork } = await import('../src/contracts')
  const tool = starter(true)[0]!
  const check = (input: string) => localCheck(tool, { ...blankWork, input })
  expect(check('exp(−2t)')).toMatchObject({ matches: false, message: expect.stringMatching(/sign/) })
  for (const input of ['e^{2t}', 'e^(2*t)', 'exp(2t)', 'e^2t']) expect(check(input)?.matches).toBe(true)
  expect(check('3 exp(2t)')).toBeUndefined()
  expect(check('a sign question?')).toBeUndefined()
  expect(check('e^(2t+1)')).toBeUndefined()
  expect(lessonContext(changeMain(example(), { entries: [localEntry(tool)] }), 1).focus).not.toMatch(
    /rate|hint|check"/,
  )
})
