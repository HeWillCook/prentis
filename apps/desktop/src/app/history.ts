import { studyDraft, type Draft, type StudyStore } from '../contracts'
import { tools } from '../teaching-tools'
import { createLesson, type LessonState } from './lesson'
import { exportReasons, initialExportOrder } from './exportTask'

export function snapshotLesson(state: LessonState): Draft['lesson'] {
  const { pending, retry, paused, ...rest } = state
  function scoped(turn: typeof retry, threadId: LessonState['threadId']): Draft['lesson']['retry'] {
    if (!turn) return
    if (turn.subjectId !== 'os' || turn.threadId !== threadId) throw new Error('Wrong thread')
    return { ...turn, subjectId: 'os', threadId }
  }
  const interrupted = scoped(pending?.turn ?? retry, state.threadId)
  return { ...rest, retry: interrupted, paused: scoped(paused, state.threadId === 'wake' ? 'questions' : 'wake'),
    error: interrupted ? 'Reply interrupted. Retry when ready.' : undefined }
}

export function restoreDraft(input: unknown): Draft & { lesson: LessonState } {
  const draft = studyDraft.parse(input)
  const { trace, saved, response, retry, submissions } = draft.lesson
  tools.stepper.restore({ version: 1, state: trace })
  if (saved) tools.stepper.restore({ version: 1, state: saved })
  tools.response.restore({ version: 1, state: response })
  const { order, reason, attempts } = draft.challenge
  if (order.filter(event => event !== 'signal' && event !== 'set').join() !== 'read,read,register,wait'
    || (reason && !Object.values(exportReasons).includes(reason))
    || attempts.some(({ checkpoint }, index) => checkpoint.activityId !== 'photo-export' || checkpoint.attemptId !== 'export-' + (index + 1))
    || submissions.some(({ checkpoint }, index) => checkpoint.activityId !== 'first-trace' || checkpoint.attemptId !== 'attempt-' + (index + 1))) {
    throw new Error('Invalid activity history')
  }
  const checkpoint = retry?.checkpoint ?? draft.lesson.paused?.checkpoint
  if (checkpoint?.kind === 'answer' && checkpoint.attemptId !== submissions.at(-1)?.checkpoint.attemptId) {
    throw new Error('Missing attempt')
  }
  if (retry) draft.lesson.error = 'Reply interrupted. Retry when ready.'
  return draft
}

export function createJournal(store: Pick<StudyStore, 'saveDraft'>, revision: number) {
  let staged: Draft | undefined
  let writing: Promise<void> | undefined
  async function drain() {
    while (staged) {
      const draft = staged
      const next = await store.saveDraft(draft, revision)
      if (next !== revision + 1) throw new Error('Unexpected revision')
      revision = next
      if (staged === draft) staged = undefined
    }
  }
  return {
    stage(draft: Draft) { staged = draft },
    flush() {
      writing ??= drain().finally(() => { writing = undefined })
      return writing
    },
  }
}

export function defaultDetails(): Omit<Draft, 'lesson'> {
  return {
    subjectId: 'os', version: 1, view: 'lesson',
    drafts: { wake: '', questions: '' }, timelineFirst: false, corrections: {},
    challenge: { order: [...initialExportOrder], reason: '', attempts: [] },
  }
}

export async function openPractice(store: StudyStore) {
  const { draft, revision } = await store.load()
  if ((revision === 0) !== (draft === null)) throw new Error('Invalid snapshot')
  const initial = draft === null ? restoreDraft({ ...defaultDetails(), view: 'progress', lesson: createLesson() }) : restoreDraft(draft)
  return { initial, journal: createJournal(store, revision), store }
}
export type Practice = Awaited<ReturnType<typeof openPractice>>
