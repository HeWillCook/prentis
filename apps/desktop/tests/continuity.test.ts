import { expect, test } from 'vitest'
import { restoreDraft, summarize, checkExport, exportReasons } from '../src/app'
import interrupted from '../../../tests/fixtures/storage/interrupted.json'

const day = 86_400_000
const at = interrupted.lesson.submissions[0]!.at
const calendar = { dayOf: (time: number) => Math.floor(time / day), addDays: (time: number, days: number) => time + days * day }

test('a teacher label cannot turn an ungraded free explanation into independent work', () => {
  const draft = example()
  const first = draft.lesson.submissions[0]!
  first.assessment!.finding = 'construct-counterexample'
  first.checkpoint.hintsUsed = 0
  first.checkpoint.response.choice = 'I have another explanation.'
  expect(summarize(draft, at, calendar).progress.level).toBe('not checked')
})

function example() {
  const draft = restoreDraft(interrupted)
  const answer = draft.lesson.submissions[0]!
  answer.assessment = { type: 'assess', version: 1, requestId: 'request-1', attemptId: 'attempt-1',
    competencyId: 'missed-wakeup', finding: 'inspect-wait-list', rationale: 'SECRET', nextPrompt: 'SECRET' }
  answer.checkpoint.hintsUsed = 1
  answer.checkpoint.response.explanation = 'SECRET'
  draft.lesson.response.explanation = 'SECRET'
  return draft
}

test('fresh context contains a gap, not the old solution or unrelated material', () => {
  const draft = example()
  const { context, progress } = summarize(draft, at + day, calendar)
  expect(context.gaps).toContain('signal-without-listeners')
  expect(context.next).toBe('photo-export')
  expect(JSON.stringify(context)).not.toContain('SECRET')
  expect(progress.level).toBe('not checked')
  draft.corrections['attempt-1'] = 'dismiss'
  expect(summarize(draft, at + day, calendar).context.gaps).toEqual([])
  expect(draft.lesson.submissions[0]?.assessment?.rationale).toBe('SECRET')
  expect(() => restoreDraft({ ...draft, subjectId: 'other' })).toThrow()
})

test('two study days: verify a new counterexample, preserve prior work and recompute corrections', () => {
  const draft = example()
  const first = draft.lesson.submissions[0]!
  first.assessment!.finding = 'construct-counterexample'
  first.checkpoint.hintsUsed = 0
  const original = structuredClone(draft.lesson)
  const challenge = { ...draft.challenge, reason: exportReasons.durable }
  expect(checkExport(challenge, at + day).correct).toBe(false)
  challenge.order = ['read', 'read', 'set', 'signal', 'register', 'wait']
  expect(checkExport({ ...challenge, reason: exportReasons.timing }, at + day).assessment?.finding).toBe('clarify')
  draft.challenge.attempts.push(checkExport(challenge, at + day))
  const summary = () => summarize(draft, at + day, calendar)
  const progress = summary().progress
  expect(progress).toMatchObject({ level: 'independent', retention: true, transfer: true })
  draft.timelineFirst = true
  expect(summary().progress).toEqual(progress)
  draft.timelineFirst = false
  expect(summary().progress).toEqual(progress)
  draft.corrections['attempt-1'] = 'unclear'
  expect(summary().progress.retention).toBe(false)
  expect(draft.lesson).toEqual(original)
})
