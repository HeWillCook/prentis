import { threadContext } from '../agent'
import { reasons, type Draft } from '../contracts'
import { exportReasons } from './exportTask'
import { deriveProgress, suggestReview, type Calendar, type Evidence } from '../learning'

export type StudyCalendar = Calendar & { dayOf(at: number): number }
export const goal = 'Reason through unfamiliar synchronization problems.'

export function summarize(draft: Draft, now: number, calendar: StudyCalendar) {
  const { lesson, challenge, corrections } = draft
  const attempts = [...lesson.submissions, ...challenge.attempts].sort((left, right) => left.at - right.at)
  const evidence: Evidence[] = []
  for (const { assessment, checkpoint, at, correct } of attempts) {
    if (!assessment || at > now) continue
    const { attemptId, activityId: task, hintsUsed, solutionSeen } = checkpoint
    const skill = task === 'first-trace' ? 'predict' : 'defend'
    const sound = skill === 'predict'
      ? assessment.finding === 'construct-counterexample' && checkpoint.response.choice === reasons.registration
      : assessment.finding === 'reflect' && checkpoint.response.choice === exportReasons.durable
    const gap = assessment.finding === 'inspect-wait-list'
    evidence.push({
      task, skill, attemptId, at, day: calendar.dayOf(at), correct,
      assisted: hintsUsed > 0, revealed: solutionSeen,
      reasoning: corrections[attemptId] ? 'unclear' : sound ? 'sound' : gap ? 'gap' : 'unclear',
    })
  }
  const progress = deriveProgress(evidence, now)
  const review = suggestReview(progress, calendar)
  const context = threadContext({
    goal,
    evidence: evidence.map(record => ({
      attemptId: record.attemptId, competencyId: 'missed-wakeup', artifact: record.task,
      gap: record.reasoning === 'gap',
    })),
    openQuestions: [lesson.retry, lesson.paused].flatMap(turn => turn && !turn.checkpoint ? [turn.requestId] : []),
  }, 'missed-wakeup')
  return { progress, review, context, attempts, evidence }
}
