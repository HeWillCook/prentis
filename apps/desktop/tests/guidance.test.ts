import { expect, test } from 'vitest'
import {
  mainThread,
  localEntry,
  starter,
  newSubject,
  parseLesson,
  acceptPlan,
  addReply,
  subjectHistory,
  guidance,
  lessonContext,
  shareFocus,
} from '../src/app'
import { subject, blankWork } from '../src/contracts'

const proposal = {
  outcome: 'Recognize stable solutions',
  reason: 'Start by reading the sign of a slope.',
  next: 1,
  steps: [
    { topic: 'Equilibria', task: 'Predict a direction', minutes: 4 },
    { topic: 'Phase lines', task: 'Sketch a solution', minutes: 8 },
  ],
}
const answer = JSON.stringify({
  text: 'Try predicting the direction.',
  plan: proposal,
  tool: { kind: 'ode', title: 'A starting value', a: -2, b: 6, initial: 1 },
})
test('a name cannot decide a course, a tool, or an outcome', () => {
  const s = newSubject('subject', 'MATH 2552')
  expect(s.topics).toEqual([])
  expect(s.goal).toBe('')
  expect(s.threads).toHaveLength(1)
  expect(s.threads[0]!.entries[0]!.tool).toBeUndefined()
  expect(guidance(s).phase).toBe('calibration')
})
test('a teacher can prepare a first activity and change the path without rewriting topic history', () => {
  const initial = newSubject('subject', 'Math')
  const draft = addReply(initial, parseLesson(answer), [])
  expect(draft.topics).toEqual([])
  expect(lessonContext(draft, 2)).toMatchObject({ proposal: true, previous: false })
  const started = acceptPlan(draft, 1)
  expect(started.goal).toEqual(proposal.outcome)
  expect(started.topics).toEqual(['Equilibria', 'Phase lines'])
  const original = guidance(started).next!
  expect(original.task).toBe('Predict a direction')
  const changed = addReply(
    started,
    parseLesson(
      JSON.stringify({
        text: 'One more check.',
        plan: {
          ...proposal,
          steps: [
            { topic: 'Signs', task: 'Mark the sign', minutes: 3 },
            { ...proposal.steps[0], topic: 'Steady states', id: original.id },
          ],
        },
        tool: { kind: 'quiz', title: 'Direction?', answer: 'up', why: 'Positive slope' },
      }),
    ),
    [],
  )
  const revised = subject.parse(acceptPlan(changed, 2))
  expect(revised.threads).toHaveLength(1)
  expect(subjectHistory(revised).find((x) => x.id === original.id)).toMatchObject({ name: 'Steady states' })
  expect(subjectHistory(revised).find((x) => x.id === original.id)?.items[0]?.entry.tool?.kind).toBe('ode')
  expect(guidance(revised).next?.topic).toBe('Signs')
  expect(JSON.stringify(shareFocus(revised.threads[0]!.entries[2]!.tool, blankWork))).not.toContain(
    'Positive slope',
  )
})
test('a broken path or unsupported action cannot replace a lesson', () => {
  const bad = { text: 'Keep going.', plan: { ...proposal, next: 99 }, tool: { kind: 'run' } }
  expect(parseLesson(JSON.stringify(bad))).toEqual({ text: bad.text })
})

test('replanning keeps older threads attached to their renamed topics and archives removed work', () => {
  const s = newSubject('s', 'Math')
  s.topics = ['Equilibria', 'Vectors']
  mainThread(s).name = 'Equilibria'
  mainThread(s).entries = [localEntry(starter(true)[0])]
  s.threads.push({
    id: 'old',
    name: 'Vectors',
    current: 0,
    draft: 'pending',
    entries: [localEntry(starter(true)[1])],
  })
  const plan = {
    ...proposal,
    steps: [{ topic: 'Fixed points', task: 'Identify a fixed point', minutes: 5, id: 'original-0' }],
  }
  const draft = addReply(s, { text: 'Start here.', tool: starter(true)[2], plan }, [])
  const result = subject.parse(acceptPlan(draft, 1))
  const history = subjectHistory(result)
  expect(history.find((t) => t.name === 'Fixed points')?.items).toHaveLength(2)
  expect(history.find((t) => t.name === 'Vectors')?.items[0]?.draft).toBe('pending')
})

test('an incomplete plan cannot open an unrelated tool over the current step', () => {
  const reply = parseLesson(
    JSON.stringify({ text: 'Check the graph.', plan: { ...proposal, next: 10 }, tool: starter(true)[1] }),
  )
  expect(reply).toEqual({ text: 'Check the graph.' })
})
