import { expect, test } from 'vitest'
import {
  abandon,
  addModule,
  createActivityModule,
  createWalkthroughModule,
  localEntry,
  newSubject,
  openKeyDispute,
  startSitting,
  subjectItems,
  updateModuleCompanionWork,
  updateModulePart,
  updateModuleWork,
  type Clock,
} from '../src/app'
import {
  activity,
  bankEntry,
  blankWork,
  classContract,
  type Subject,
  type Walkthrough,
} from '../src/contracts'

const day = '2026-12-14'
const now = Date.UTC(2026, 11, 14, 10)
let seq = 0
function clock(at = now): Clock {
  return { now: at, day, id: () => 'desk-' + ++seq }
}

const twoStep = activity.parse({
  kind: 'steps',
  title: 'Solve it',
  steps: [
    { ask: 'First step?', why: 'The first answer is 7.' },
    { ask: 'Second step?', why: 'The second answer is 9.' },
  ],
})

const companion = activity.parse({
  kind: 'canvas',
  version: 1,
  title: 'Residual slope',
  control: { label: 'Slope m', min: 0, max: 2, start: 1, step: 0.5 },
  blocks: [{ kind: 'curve', label: 'Line', x: [0, 2], y: [0, 4], formula: ['t', 'x', '*'], probe: true }],
})

const method: Walkthrough = {
  title: 'Method',
  steps: [
    { how: 'Start at 1.', why: 'Compare the residuals.', at: 1 },
    { how: 'Move to 2.', why: 'The slope doubles.', at: 2 },
  ],
}

const formula = bankEntry.parse({
  id: 'b-sheet',
  kind: 'formula',
  title: 'MSE',
  body: 'MSE = SSE / (n - p)',
  topic: 'algebra',
  source: { kind: 'learner', label: 'Typed it in' },
  status: 'confirmed',
  by: 'learner',
  createdAt: 1,
  updatedAt: 1,
})

function deskSubject(): Subject {
  let data = newSubject('protect', 'Protection')
  data = addModule(data, createActivityModule('steps-mod', twoStep, 10))
  data = addModule(
    data,
    createWalkthroughModule('walk-mod', method, 20, [], 'agent', undefined, undefined, {
      companion,
      companionWork: { ...blankWork, value: 1 },
    }),
  )
  return {
    ...data,
    topics: ['algebra'],
    contract: classContract.parse({ exam: { date: '2026-12-20' } }),
    bank: [formula],
    threads: [
      {
        ...data.threads[0]!,
        entries: [{ ...localEntry(twoStep), topicId: 'algebra' }],
        current: 0,
      },
    ],
    evidence: [
      {
        id: 'e1',
        thread: 'first',
        at: 100,
        day: '2026-12-10',
        topicId: 'algebra',
        board: 0,
        step: 0,
        task: '0123456789abcdef',
        result: 'revealed',
        keyed: false,
        help: { hint: 0, walkthrough: false, visual: false, revealed: true },
      },
    ],
  }
}

function itemId(data: Subject): string {
  return subjectItems(data).find((item) => item.ref.kind === 'bank')!.id
}

function start(data = deskSubject()) {
  return startSitting(data, clock(), { itemIds: [itemId(data)] })
}

test('a sitting refuses non-Beat answer reveals in updateModuleWork while ordinary work still updates', () => {
  const started = start()
  expect(started.reason).toBeUndefined()
  const live = started.data

  // Showing the current step's answer or recording a shown response would reveal it.
  expect(updateModuleWork(live, 'steps-mod', { ...blankWork, shown: true })).toBe(live)
  expect(
    updateModuleWork(live, 'steps-mod', {
      ...blankWork,
      responses: { '0': { input: '7', shown: true } },
    }),
  ).toBe(live)

  // Typing and moving without revealing still update the desk.
  const typed = updateModuleWork(live, 'steps-mod', { ...blankWork, input: '7' })
  expect(typed).not.toBe(live)
  expect(typed.workspace?.modules.find((m) => m.id === 'steps-mod')).toMatchObject({
    kind: 'activity',
    work: { input: '7' },
  })
  const moved = updateModuleWork(live, 'steps-mod', { ...blankWork, index: 1, input: '' })
  expect(moved.workspace?.modules.find((m) => m.id === 'steps-mod')).toMatchObject({
    kind: 'activity',
    work: { index: 1, shown: false },
  })

  // Moving to a different, newly revealed step is also refused.
  let preRevealed = deskSubject()
  preRevealed = updateModuleWork(preRevealed, 'steps-mod', { ...blankWork, shown: true })
  const second = start(preRevealed).data
  expect(updateModuleWork(second, 'steps-mod', { ...blankWork, index: 1, shown: true })).toBe(second)

  // After the sitting, reveals work normally again.
  const abandoned = abandon(live, clock()).data
  const revealed = updateModuleWork(abandoned, 'steps-mod', { ...blankWork, shown: true })
  expect(revealed).not.toBe(abandoned)
  expect(revealed.workspace?.modules.find((m) => m.id === 'steps-mod')).toMatchObject({
    kind: 'activity',
    work: { shown: true },
  })
})

test('walkthrough part and companion work stay frozen during a sitting and change normally outside it', () => {
  const started = start()
  const live = started.data
  expect(updateModulePart(live, 'walk-mod', 1)).toBe(live)
  expect(updateModuleCompanionWork(live, 'walk-mod', { ...blankWork, value: 1.5 })).toBe(live)

  // Ordinary use before a sitting still advances the part and moves the companion.
  const before = deskSubject()
  const advanced = updateModulePart(before, 'walk-mod', 1)
  expect(advanced.workspace?.modules.find((m) => m.id === 'walk-mod')).toMatchObject({
    kind: 'walkthrough',
    part: 1,
    companionWork: { value: 2 },
  })
  const moved = updateModuleCompanionWork(advanced, 'walk-mod', { ...blankWork, value: 0.5 })
  expect(moved.workspace?.modules.find((m) => m.id === 'walk-mod')).toMatchObject({
    kind: 'walkthrough',
    companionWork: { value: 0.5 },
  })
})

test('openKeyDispute changes nothing during a sitting and works once it ends', () => {
  const started = start()
  expect(started.reason).toBeUndefined()
  const live = started.data
  const refused = openKeyDispute(live, '0123456789abcdef', 'The key looks wrong.', clock())
  expect(refused.reason).toMatch(/sitting/i)
  expect(refused.data).toBe(live)
  expect(refused.saved).toBeUndefined()
  expect(live.keyDisputes).toBeUndefined()

  const abandoned = abandon(live, clock()).data
  const opened = openKeyDispute(abandoned, '0123456789abcdef', 'The key looks wrong.', clock())
  expect(opened.reason).toBeUndefined()
  expect(opened.saved?.kind).toBe('dispute')
  expect(opened.data.keyDisputes).toMatchObject([
    { task: '0123456789abcdef', note: 'The key looks wrong.' },
  ])
})
