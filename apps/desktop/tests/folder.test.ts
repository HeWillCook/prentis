import { expect, test } from 'vitest'
import { newSubject, localEntry, starter, mainThread, applyFolderEdits } from '../src/app'

test('reviewed lesson edits change the workbench and keep the learner draft and answer', () => {
  const data = newSubject('math', '2552')
  const t = mainThread(data)
  t.entries = [localEntry(starter(true)[0])]
  t.draft = 'why?'
  t.entries[0]!.work = { index: 0, input: 'product rule', shown: false }
  const result = applyFolderEdits(data, [
    { path: 'Lessons/0-0.md', body: 'Consider the derivative.' },
    {
      path: 'Artifacts/0-0.json',
      body: JSON.stringify({ ...t.entries[0]!.tool, title: 'Solve this revised problem' }),
    },
  ])
  expect(mainThread(result).entries[0]).toMatchObject({
    text: 'Consider the derivative.',
    tool: { title: 'Solve this revised problem' },
    work: { input: 'product rule' },
  })
  expect(mainThread(result).draft).toBe('why?')
  expect(t.entries[0]!.text).not.toBe('Consider the derivative.')
})
test('invalid file batches fail together and cannot replace learner history', () => {
  const data = newSubject('math', '2552')
  for (const file of [
    { path: 'Study.json', body: '{}' },
    { path: 'Lessons/../../other.md', body: 'unsafe' },
    { path: 'Artifacts/0-0.json', body: '{"kind":"run"}' },
    { path: 'Inbox/surprise.json', body: '{"text":"new","work":{"input":"spoof"}}' },
  ])
    expect(() => applyFolderEdits(data, [{ path: 'Lessons/0-0.md', body: 'first' }, file])).toThrow()
  expect(mainThread(data).entries[0]!.text).not.toBe('first')
})
test('an inbox lesson adds a real interactive activity without sending the current draft', () => {
  const data = newSubject('math', '2552')
  mainThread(data).draft = 'private question'
  const result = applyFolderEdits(data, [
    { path: 'Inbox/first.json', body: JSON.stringify({ text: 'Try a prediction', tool: starter(true)[1] }) },
  ])
  expect(mainThread(result)).toMatchObject({ draft: 'private question', current: 1 })
  expect(mainThread(result).entries[1]).toMatchObject({ question: '', tool: { kind: 'ode' } })
})

test('replacing a worked problem keeps its old answer with the old tool', () => {
  const data = newSubject('math', '2552')
  const t = mainThread(data)
  t.entries = [localEntry(starter(true)[0])]
  t.entries[0]!.work = { index: 0, shown: false, input: 'my calculation' }
  const revised = applyFolderEdits(data, [{ path: 'Artifacts/0-0.json', body: JSON.stringify(starter(true)[1]) }])
  expect(mainThread(revised).entries[0]).toMatchObject({ tool: { kind: 'ode' }, work: { input: '' } })
  expect(mainThread(revised).entries[1]).toMatchObject({
    tool: { kind: 'steps' },
    work: { input: 'my calculation' },
  })
})
test('path edits retain linked topic history and inbox changes cannot approve themselves', () => {
  const data = newSubject('math', '2552')
  data.journey = {
    accepted: 0,
    archived: [],
    steps: [{ id: 'first', topic: 'ODE', minutes: 5, task: 'Find equilibrium' }],
    next: 'first',
    reason: 'Test',
  }
  const path = {
    goal: 'Look at solutions',
    deadline: '',
    journey: { ...data.journey, steps: [{ ...data.journey.steps[0], topic: 'Slope fields' }] },
  }
  const revised = applyFolderEdits(data, [{ path: 'Path.json', body: JSON.stringify(path) }])
  expect(revised.topics).toEqual(['Slope fields'])
  expect(revised.journey?.next).toBe('first')
  path.journey.accepted = 1
  expect(() => applyFolderEdits(data, [{ path: 'Path.json', body: JSON.stringify(path) }])).toThrow()
})
