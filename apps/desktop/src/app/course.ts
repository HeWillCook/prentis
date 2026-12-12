import type { Draft, TimelineArtifact } from '../contracts'
import { deriveProgress } from '../learning'
import { initialExportOrder } from './exportTask'
import { predictionPause } from './lesson'
import { summarize, type StudyCalendar } from './summary'

type Exercise = {
  id: TimelineArtifact['activityId']
  route: 'wake' | 'export'
  title: string
  artifact: string
}

export const coursePath = [
  { id: 'wakeups', title: 'Missed wake-ups', objective: 'Predict whether a waiting worker wakes up.',
    exercise: { id: 'first-trace', route: 'wake', title: 'Worker timeline', artifact: 'Worker timeline' } },
  { id: 'subscriptions', title: 'Event subscriptions', objective: 'Find an ordering that loses a completion event.',
    exercise: { id: 'photo-export', route: 'export', title: 'Photo export', artifact: 'Export order' } },
] as const satisfies readonly { id: string; title: string; objective: string; exercise: Exercise }[]

export type TopicId = typeof coursePath[number]['id']

export function courseOverview(draft: Draft, now: number, calendar: StudyCalendar) {
  const summary = summarize(draft, now, calendar)
  const { attempts, evidence, progress } = summary
  const topics = coursePath.map(topic => {
    const activity = topic.exercise.id
    const work = attempts.filter(item => item.checkpoint.activityId === activity)
    const artifacts = (draft.artifacts ?? []).filter(item => item.activityId === activity)
    const result = deriveProgress(evidence.filter(record => record.task === activity), now)
    const started = activity === 'first-trace'
      ? !!draft.lesson.saved || draft.lesson.response.prediction !== null || !!draft.lesson.response.choice
        || draft.lesson.trace.cursor !== predictionPause || !!draft.lesson.hintsUsed || draft.lesson.solutionSeen
      : !!draft.challenge.editing || !!draft.challenge.reason || draft.challenge.order.join() !== initialExportOrder.join()
    return { ...topic, work, artifacts, result, started: started || work.length > 0 }
  })
  const interrupted = [draft.lesson.retry, draft.lesson.paused].some(turn => turn?.checkpoint?.kind === 'answer')
  const resume = interrupted ? 'first-trace' : draft.challenge.editing ? 'photo-export' : undefined
  const active = topics.find(topic => topic.exercise.id === resume)
    ?? topics.find(topic => topic.started && !topic.work.length)
  const remaining = topics.find(topic => !topic.work.length)
  const retry = topics.find(topic => topic.exercise.id === progress.latest?.task && progress.freshCheck)
  const next = active ?? remaining ?? retry ?? topics[0]!
  const practiced = topics.filter(topic => topic.work.length).length
  return { ...summary, topics, next, practiced, interrupted }
}

export type Course = ReturnType<typeof courseOverview>
export type Topic = Course['topics'][number]
