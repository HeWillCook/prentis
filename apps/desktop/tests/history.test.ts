import { expect, test, vi } from 'vitest'
import { createJournal, restoreDraft, snapshotLesson, reduceLesson } from '../src/app'
import interrupted from '../../../tests/fixtures/storage/interrupted.json'
import foreign from '../../../tests/fixtures/storage/foreign.json'

test('reopen exact work offline without automatically requesting feedback', () => {
  const draft = restoreDraft(interrupted)
  expect(draft.lesson.pending).toBeUndefined()
  expect(draft.lesson.retry?.checkpoint?.attemptId).toBe('attempt-1')
  expect(draft.lesson.trace.cursor).toBe(2)
  expect(draft.lesson.response.choice).toBe(interrupted.lesson.response.choice)
  expect(() => restoreDraft(foreign)).toThrow()
  expect(() => restoreDraft({ ...interrupted, version: 2 })).toThrow()
  const swapped = structuredClone(interrupted)
  swapped.lesson.submissions[0]!.checkpoint.activityId = 'photo-export'
  expect(() => restoreDraft(swapped)).toThrow()
  expect(() => restoreDraft({ ...interrupted, challenge: { ...interrupted.challenge, order: interrupted.lesson.trace.order } })).toThrow()
  const pending = { turn: draft.lesson.retry!, revision: 3, text: 'partial' }
  const saved = snapshotLesson({ ...draft.lesson, pending, retry: undefined })
  expect(saved).not.toHaveProperty('pending')
  expect(saved.retry).toEqual(pending.turn)
  expect(JSON.stringify(saved)).not.toContain('partial')
})

test('artifact data is local to the activity and cannot contain an incompatible trace', () => {
  const artifact = { version: 1, id: 'copy-1', activityId: 'first-trace', at: 10,
    order: ['read', 'set', 'register', 'signal', 'wait'], buffered: true }
  const saved = { ...interrupted, artifacts: [artifact] }
  expect(restoreDraft(saved).artifacts).toEqual([artifact])
  for (const change of [{ version: 2 }, { activityId: 'photo-export' }, { order: ['signal'] }, { code: 'invalid' }]) {
    expect(() => restoreDraft({ ...saved, artifacts: [{ ...artifact, ...change }] })).toThrow()
  }
  expect(() => restoreDraft({ ...saved, artifacts: [artifact, artifact] })).toThrow()
})

test('coalesce edits, serialize saves and keep unsaved changes for manual retry', async () => {
  const saveDraft = vi.fn().mockRejectedValueOnce(new Error('full')).mockResolvedValueOnce(2).mockResolvedValueOnce(3)
  const journal = createJournal({ saveDraft }, 1)
  const draft = restoreDraft(interrupted)
  journal.stage(draft)
  const edited = { ...draft, drafts: { ...draft.drafts, wake: 'Unsent question' } }
  journal.stage(edited)
  await expect(journal.flush()).rejects.toThrow('full')
  expect(saveDraft).toHaveBeenCalledWith(edited, 1)
  const saving = journal.flush()
  journal.stage(draft)
  await Promise.all([saving, journal.flush()])
  expect(saveDraft).toHaveBeenCalledTimes(3)
  expect(saveDraft).toHaveBeenLastCalledWith(draft, 2)
})

test('visiting Questions and reopening does not lose an interrupted assessment', () => {
  const draft = restoreDraft(interrupted)
  const other = reduceLesson(draft.lesson, { type: 'switch', threadId: 'questions' })
  const reopened = restoreDraft({ ...draft, lesson: snapshotLesson(other) })
  expect(reopened.lesson.retry).toBeUndefined()
  const original = reduceLesson(reopened.lesson, { type: 'switch', threadId: 'wake' })
  expect(original.pending).toBeUndefined()
  expect(original.retry?.checkpoint?.attemptId).toBe('attempt-1')
  expect(reduceLesson(original, { type: 'retry' }).submissions).toHaveLength(1)
})
