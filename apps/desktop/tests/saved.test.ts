import { expect, test } from 'vitest'
import {
  addModule,
  applyModuleUpdate,
  changeMain,
  closeModule,
  finishTurn,
  lessonContext,
  localEntry,
  parseLesson,
  createActivityModule,
  createReferenceModule,
  ensureWorkspace,
  isPracticeCopy,
  newSubject,
  openDocumentSource,
  openSaved,
  removeSaved,
  renameSaved,
  saveModule,
  suggestSavedName,
  updateModuleWork,
} from '../src/app'
import { activity, blankWork, subject, type Share, type Subject } from '../src/contracts'

const laplace = activity.parse({
  kind: 'steps',
  title: 'Solve using Laplace transforms',
  steps: [
    { ask: 'Take the transform of $y\'\' + 4y = 0$.', why: 'Use the derivative rule.' },
    { ask: 'Solve for $Y(s)$.', why: 'Group the $Y(s)$ terms.' },
  ],
})

const beat = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Logistic growth',
  archetype: 'repair',
  stages: [
    {
      id: 'one',
      label: 'Predict',
      blocks: [
        {
          kind: 'predict',
          id: 'p1',
          prompt: 'What happens near the carrying capacity?',
          choices: ['Growth slows', 'Growth speeds up'],
          answer: 'Growth slows',
          why: 'The factor (1 - P/K) shrinks toward zero.',
        },
      ],
    },
  ],
})

function withSteps(id = 'laplace', topicId?: string): Subject {
  return addModule(newSubject('calc', 'Calculus'), createActivityModule(id, laplace, 1, [], 'agent', topicId))
}

test('saving keeps the definition, never the work done in it', () => {
  let data = withSteps()
  data = updateModuleWork(data, 'laplace', { ...blankWork, input: 's^2 Y - 4', shown: true })
  const result = saveModule(data, 'laplace', 10)
  expect(result.status).toBe('saved')
  const item = result.data.saved![0]!
  expect(item.kind).toBe('activity')
  expect(item.name).toBe('Solve using Laplace transforms · practice')
  expect(JSON.stringify(item)).not.toContain('s^2 Y - 4')
  expect(item.from).toBe('laplace')
  expect(subject.safeParse(result.data).success).toBe(true)
})

test('a learner-chosen name wins and is trimmed', () => {
  const result = saveModule(withSteps(), 'laplace', 10, '  Laplace drill  ')
  expect(result.data.saved![0]!.name).toBe('Laplace drill')
})

test('suggested names stay distinguishable when titles repeat', () => {
  let data = withSteps('a')
  data = { ...data, journey: undefined }
  data = saveModule(data, 'a', 10).data
  data = addModule(data, createActivityModule('b', laplace, 2))
  const second = suggestSavedName(data, ensureWorkspace(data).modules.find((m) => m.id === 'b')!, '2026-12-13')
  expect(second).not.toBe(data.saved![0]!.name)
  expect(second).toBe('Solve using Laplace transforms · practice · Dec 13')
})

test('a Beat is named by its title and archetype', () => {
  const data = addModule(newSubject('bio', 'Biology'), createActivityModule('beat1', beat, 1))
  const mod = ensureWorkspace(data).modules.find((m) => m.id === 'beat1')!
  expect(suggestSavedName(data, mod)).toBe('Logistic growth · repair beat')
})

test('saving the same card twice does not duplicate it', () => {
  const once = saveModule(withSteps(), 'laplace', 10).data
  const twice = saveModule(once, 'laplace', 11)
  expect(twice.status).toBe('exists')
  expect(twice.data.saved).toHaveLength(1)
})

test('uploads are not saved again; they are always searchable', () => {
  let data = newSubject('calc', 'Calculus')
  data = { ...data, sources: [{ id: 'mid', name: 'Midterm 2.pdf', disk: { path: 'Midterm 2.pdf', size: 1, stamp: '1' } }] }
  const opened = openDocumentSource(data, data.sources[0]!, 3)
  const result = saveModule(opened.data, opened.moduleId, 10)
  expect(result.status).toBe('upload')
  expect(result.data.saved ?? []).toHaveLength(0)
})

test('reopening a saved item opens a fresh practice copy, and reopening again focuses it', () => {
  let data = withSteps()
  data = updateModuleWork(data, 'laplace', { ...blankWork, input: 'old answer', shown: true })
  data = saveModule(data, 'laplace', 10).data
  const savedId = data.saved![0]!.id
  const first = openSaved(data, savedId, 20)!
  const copy = ensureWorkspace(first.data).modules.find((m) => m.id === first.moduleId)!
  expect(copy.savedId).toBe(savedId)
  expect(copy.kind === 'activity' && copy.work).toEqual(blankWork)
  expect(isPracticeCopy(copy)).toBe(true)
  expect(first.data.evidence ?? []).toEqual(data.evidence ?? [])
  const again = openSaved(first.data, savedId, 30)!
  expect(again.moduleId).toBe(first.moduleId)
  expect(ensureWorkspace(again.data).modules.filter((m) => m.savedId === savedId)).toHaveLength(1)
})

test('a reopened saved Beat does not tuck away the lesson in progress', () => {
  let data = addModule(newSubject('bio', 'Biology'), createActivityModule('beat1', beat, 1))
  data = saveModule(data, 'beat1', 2).data
  data = addModule(data, createActivityModule('beat2', { ...beat, title: 'Exponential growth' }, 3))
  const opened = openSaved(data, data.saved![0]!.id, 4)!
  const lesson = ensureWorkspace(opened.data).modules.find((m) => m.id === 'beat2')!
  expect(lesson.open && !lesson.minimized).toBe(true)
})

test('a teacher reply cannot rename a saved item', () => {
  let data = addModule(newSubject('n', 'Notes'), createReferenceModule('sheet', { title: 'Trig identities', sections: [{ body: 'sin^2 + cos^2 = 1' }] }, 1))
  data = saveModule(data, 'sheet', 2, 'My trig sheet').data
  const opened = openSaved(data, data.saved![0]!.id, 3)!
  const updated = applyModuleUpdate(opened.data, { moduleId: opened.moduleId, title: 'Renamed by teacher' })
  expect(updated.data.saved![0]!.name).toBe('My trig sheet')
})

test('renaming retitles its copies, so the card matches what you search for', () => {
  const start = withSteps()
  const originalTitle = ensureWorkspace(start).modules.find((m) => m.id === 'laplace')!.title
  let data = saveModule(start, 'laplace', 10).data
  const savedId = data.saved![0]!.id
  const opened = openSaved(data, savedId, 20)!
  data = renameSaved(opened.data, savedId, 'Transforms')
  const titles = ensureWorkspace(data).modules.map((m) => [m.id, m.title])
  expect(titles).toContainEqual([opened.moduleId, 'Transforms'])
  expect(titles).toContainEqual(['laplace', originalTitle])
})

test('rename ignores a blank name, and remove keeps the copies already on the desk', () => {
  let data = saveModule(withSteps(), 'laplace', 10).data
  const savedId = data.saved![0]!.id
  data = renameSaved(data, savedId, 'Transforms')
  expect(data.saved![0]!.name).toBe('Transforms')
  expect(renameSaved(data, savedId, '   ')).toBe(data)
  const opened = openSaved(data, savedId, 20)!
  const removed = removeSaved(opened.data, savedId)
  expect(removed.saved).toEqual([])
  expect(ensureWorkspace(removed).modules.some((m) => m.id === opened.moduleId)).toBe(true)
})

test('reopening brings back an untouched closed copy instead of piling up new ones', () => {
  let data = saveModule(withSteps(), 'laplace', 10).data
  const savedId = data.saved![0]!.id
  const first = openSaved(data, savedId, 20)!
  data = closeModule(first.data, first.moduleId)
  const again = openSaved(data, savedId, 30)!
  expect(again.moduleId).toBe(first.moduleId)
  // A closed copy with work in it stays in History; reopening starts clean.
  data = closeModule(updateModuleWork(again.data, again.moduleId, { ...blankWork, input: 'tried' }), again.moduleId)
  const fresh = openSaved(data, savedId, 40)!
  expect(fresh.moduleId).not.toBe(first.moduleId)
  expect(ensureWorkspace(fresh.data).modules.find((m) => m.id === fresh.moduleId)!.kind === 'activity').toBe(true)
})

test('help asked from a saved practice copy never lands on the lesson board', () => {
  let data = changeMain(newSubject('calc', 'Calculus'), { entries: [localEntry(laplace)], current: 0 })
  data = addModule(data, createActivityModule('laplace', laplace, 1, [], 'agent', undefined, 0))
  data = saveModule(data, 'laplace', 2).data
  const copy = openSaved(data, data.saved![0]!.id, 3)!
  data = copy.data
  const share: Share = {
    ...lessonContext(data, 1, [], undefined, copy.moduleId),
    check: 'Walk me through this method before I try.',
    focus: JSON.stringify({ moduleId: copy.moduleId, request: 'walkthrough' }),
    refs: [],
    id: data.id,
    install: 'local',
    model: 'gemini-4-neon-medium',
    revision: 1,
  }
  const reply = parseLesson(
    JSON.stringify({ text: 'Here is the method.', walkthrough: { title: 'Method', steps: [{ how: 'Transform.', why: 'Linear.' }] } }),
    true,
  )
  const turn = finishTurn(data, data, reply, share, { now: 5, day: '2026-12-13', id: () => 'x' })
  expect(turn.data.pendingHelp).toEqual(data.pendingHelp)
  expect(turn.data.evidence ?? []).toEqual(data.evidence ?? [])
})

test('saving and reopening a walkthrough with a companion visual preserves the companion', () => {
  const companion = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Residual slope',
    control: { label: 'Slope m', min: 0, max: 2, start: 1, step: 0.5 },
    blocks: [{ kind: 'curve', label: 'Line', x: [0, 2], y: [0, 4], formula: ['t', 'x', '*'], probe: true }],
  })
  const wt = { title: 'Linear regression intuition', steps: [{ how: 'Start at slope 1.', why: 'Compare residuals.', at: 1 }] }
  let data = newSubject('stats', 'Statistics')
  data = addModule(data, {
    id: 'w1',
    kind: 'walkthrough',
    open: true,
    title: wt.title,
    createdAt: 1,
    origin: 'agent',
    refs: [],
    walkthrough: wt,
    part: 0,
    companion,
    companionWork: { ...blankWork, value: 1 },
    notes: [],
  })
  const saved = saveModule(data, 'w1', 2, 'Regression walkthrough')
  expect(saved.status).toBe('saved')
  data = closeModule(saved.data, 'w1')
  const reopened = openSaved(data, saved.data.saved![0]!.id, 3)!
  const mod = ensureWorkspace(reopened.data).modules.find((m) => m.id === reopened.moduleId)!
  expect(mod.kind).toBe('walkthrough')
  if (mod.kind === 'walkthrough') {
    expect(mod.companion).toEqual(companion)
    expect(mod.companionWork?.value).toBe(1)
  }
})
