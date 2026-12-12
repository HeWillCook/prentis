import { expect, test } from 'vitest'
import { deriveProgress, type Evidence } from './progress'
import { suggestReview } from './review'

const day = 86_400_000
const base: Evidence = {
  attemptId: 'one', task: 'wake', skill: 'predict', at: day, correct: true, reasoning: 'sound',
  assisted: false, revealed: false, day: 1,
}
const second: Evidence = { ...base, attemptId: 'two', task: 'export', skill: 'defend', at: day * 2, day: 2 }
const progress = (...records: Evidence[]) => deriveProgress(records, day * 4)

test('supported is not independent; guesses, reading, asking and time are not evidence', () => {
  expect(progress({ ...base, assisted: true }).level).toBe('with help')
  expect(progress(base).level).toBe('independent')
  expect(progress({ ...base, reasoning: 'unclear' }).level).toBe('not checked')
  expect(progress({ ...base, correct: false }).level).toBe('not checked')
  expect(progress().level).toBe('not checked')
  expect(deriveProgress([base], day)).toEqual(progress(base))
  expect(progress({ ...base, revealed: true }, { ...base, attemptId: 'again' }).level).toBe('with help')
})

test('changing nouns is not transfer, and a calendar boundary alone is not retention', () => {
  expect(progress(base, { ...second, skill: 'predict' }).transfer).toBe(false)
  expect(progress(base, { ...second, at: second.at - 1 }).retention).toBe(false)
  expect(progress(base, { ...second, day: 1 }).retention).toBe(false)
  expect(progress(base, { ...second, assisted: true }).transfer).toBe(false)
  expect(progress(base, second)).toMatchObject({ transfer: true, retention: true, level: 'independent' })
  expect(progress({ ...base, assisted: true }, second)).toMatchObject({ transfer: true, retention: false })
})

test('conflict calls for another check rather than deleting previous support', () => {
  const conflict = progress(base, { ...second, correct: false })
  expect(conflict.level).toBe('independent')
  expect(conflict.freshCheck).toBe(true)
  expect(conflict.support).toEqual(['one'])
})

test('schedule tomorrow, three days or earlier for an exam', () => {
  const calendar = { addDays: (at: number, days: number) => at + days * day }
  expect(suggestReview(progress(), calendar)).toBeNull()
  expect(suggestReview(progress({ ...base, assisted: true }), calendar)?.at).toBe(day * 2)
  expect(suggestReview(progress(base), calendar)?.at).toBe(day * 4)
  expect(suggestReview(progress(base), { ...calendar, exam: day * 2 })?.at).toBe(day * 2)
})
