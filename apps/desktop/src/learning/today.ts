import type { PathLevel } from './progress'
import { dayNumber, parkReturned } from './review'
import type { WatchForDraft } from './slips'

// Today: the one recommended next step, why now, and about how long. This is the ranking
// `openingOffer` grew into (X16): it reads evidence, return dates, due items and exam
// proximity, and it is derived on every read — nothing here is stored and nothing here
// contacts a teacher. It shows one lead action and one count, never a dashboard.

// A path step as the ranking needs it: what to call it, what to ask the teacher for, and the
// rough minutes the path already carries. The same shape `guidance` builds.
export type TodayStep = {
  id: string
  topic: string
  task: string
  minutes: number
}

// The parked step, compact: the ranking only needs its name, its reason and its return day.
export type TodayPark = {
  id: string
  step: number
  topicId?: string
  reason: string
  returnBy: string
}

// The day's queue as `dueReview` already reports it. The ranking reads counts, never items.
export type TodayDue = {
  dueToday: number
  backlog: number
  estimateMinutes: number
}

// The soonest date on the subject's overview (from the class contract's exam dates when the
// teacher has filled them in) and the label the learner gave it.
export type TodayExam = { day: string; label: string }

// Exactly one lead. A missing `minutes` is honest: the estimate is omitted rather than made up.
export type TodayAction =
  | { kind: 'reviews'; reason: string }
  | {
      kind: 'step'
      stepId: string
      title: string
      task: string
      reason: string
      minutes?: number
    }
  | {
      kind: 'continue'
      title: string
      task?: string
      stepId?: string
      moduleId?: string
      reason: string
      minutes?: number
    }
  | {
      kind: 'resume'
      parkId: string
      stepId?: string
      title: string
      reason: string
      minutes?: number
      returnBy: string
    }
  | { kind: 'ask'; reason: string }

export type TodayReturn = {
  id: string
  stepId?: string
  title: string
  reason: string
  returnBy: string
  minutes?: number
}

export type TodayOffer = {
  kind: 'watch-for'
  draft: WatchForDraft
}

export type TodayPlan = {
  lead: TodayAction
  /** Present only while something is due; the card shows one due line from it. */
  due?: TodayDue
  /** Parked steps whose return day has passed, soonest first, at most three. */
  returns: TodayReturn[]
  /** At most one, and only the one this session may show. The caller decides that. */
  offer?: TodayOffer
}

// A Beat the learner started and left before finishing. It outranks a due review until it
// is done, so Today leads with Continue instead of making them remember the half-finished work.
export type TodayInterrupted = {
  title: string
  task?: string
  stepId?: string
  moduleId?: string
  minutes?: number
}

export type TodayInput = {
  steps: readonly TodayStep[]
  /** The step the path is on, so a later unchecked one never jumps the queue. */
  next?: string
  levels: ReadonlyMap<string, PathLevel>
  parked: readonly TodayPark[]
  due: TodayDue
  exam?: TodayExam
  interrupted?: TodayInterrupted
}

// An exam this close changes what leads: a topic not yet checked is worth more than the
// queue, because the queue comes back tomorrow and the exam does not.
export const examLeadDays = 3
// Today never lists more than three returns: one action, one count, not a second backlog.
export const todayReturnLimit = 3
// Only an assessment promotes a step over due reviews. A reading week or a homework deadline
// still explains a step's why-now, but the queue keeps the lead: it is the thing that decays.
const examLike = /\b(exam|midterm|final|quiz|test)s?\b/i

function isExamLike(label: string) {
  return examLike.test(label)
}

// The label is the learner's own words, so it is quoted as written: "MSE midterm" is a name,
// not a sentence to fold into lower case.
function examReason(exam: TodayExam, days: number) {
  return days === 0 ? `${exam.label} is today` : `${exam.label} in ${days} ${days === 1 ? 'day' : 'days'}`
}

// The step's reason is the same sentence the path uses: what the evidence says about it, and
// — only when there is one — why the date makes it urgent now.
function stepReason(level: PathLevel, exam?: { text: string }) {
  const checked = level === 'not checked' ? 'Not checked' : 'Next on your path'
  return exam ? `${checked} · ${exam.text}` : checked
}

function topicTitle(steps: readonly TodayStep[], topicId: string | undefined, fallbackStep: number) {
  return steps.find((step) => step.id === topicId)?.topic ?? 'Step ' + (fallbackStep + 1)
}

// The ranking, with no subject and no clock: every input is already the learner's own day.
export function rankToday(input: TodayInput, today: string): TodayPlan {
  const todayNumber = dayNumber(today)
  const daysToExam = input.exam ? dayNumber(input.exam.day) - todayNumber : NaN
  // Any upcoming date still explains a step's why-now; only an assessment in the next three
  // days changes what leads. An exam already past says nothing.
  const examDays =
    input.exam && Number.isFinite(daysToExam) && daysToExam >= 0 ? daysToExam : undefined
  const examSoon =
    !!input.exam && examDays !== undefined && examDays <= examLeadDays && isExamLike(input.exam.label)
  const exam = input.exam && examDays !== undefined ? { text: examReason(input.exam, examDays) } : undefined

  // The next step the evidence has not checked. The path's own next step wins when it is
  // still unchecked, so a later topic never jumps the queue. Parked steps are skipped: an
  // unreturned park is a pause, and a returned one is offered by name in the returns list.
  const nextStep = input.next ? input.steps.find((step) => step.id === input.next) : undefined
  const unchecked =
    (nextStep && (input.levels.get(nextStep.id) ?? 'not checked') === 'not checked' ? nextStep : undefined) ??
    input.steps.find((step) => (input.levels.get(step.id) ?? 'not checked') === 'not checked')

  const returns: TodayReturn[] = input.parked
    .filter((park) => parkReturned(park.returnBy, today))
    .sort((left, right) => dayNumber(left.returnBy) - dayNumber(right.returnBy) || left.id.localeCompare(right.id))
    .slice(0, todayReturnLimit)
    .map((park) => {
      const step = input.steps.find((candidate) => candidate.id === park.topicId)
      return {
        id: park.id,
        ...(park.topicId ? { stepId: park.topicId } : {}),
        title: topicTitle(input.steps, park.topicId, park.step),
        reason: park.reason,
        returnBy: park.returnBy,
        ...(step ? { minutes: step.minutes } : {}),
      }
    })

  const due = input.due.dueToday > 0 ? input.due : undefined
  const firstReturn = returns[0]

  let lead: TodayAction
  if (input.interrupted) {
    const { title, task, stepId, moduleId, minutes } = input.interrupted
    lead = {
      kind: 'continue',
      title,
      ...(task ? { task } : {}),
      ...(stepId ? { stepId } : {}),
      ...(moduleId ? { moduleId } : {}),
      ...(minutes !== undefined ? { minutes } : {}),
      reason: 'You were part-way through this Beat.',
    }
  } else if (due) {
    // Due review is the one routine step a learner forgets to open, so it leads whenever it
    // is waiting; the exam can still explain the next step when nothing is due.
    lead = {
      kind: 'reviews',
      reason: 'Due today — review now while they’re fresh.',
    }
  } else if (examSoon && input.exam && unchecked) {
    lead = {
      kind: 'step',
      stepId: unchecked.id,
      title: unchecked.topic,
      task: unchecked.task,
      reason: stepReason(input.levels.get(unchecked.id) ?? 'not checked', exam),
      minutes: unchecked.minutes,
    }
  } else if (firstReturn) {
    lead = {
      kind: 'resume',
      parkId: firstReturn.id,
      ...(firstReturn.stepId ? { stepId: firstReturn.stepId } : {}),
      title: firstReturn.title,
      reason: 'Its return day has passed.',
      returnBy: firstReturn.returnBy,
      ...(firstReturn.minutes !== undefined ? { minutes: firstReturn.minutes } : {}),
    }
  } else if (unchecked) {
    lead = {
      kind: 'step',
      stepId: unchecked.id,
      title: unchecked.topic,
      task: unchecked.task,
      reason: stepReason(input.levels.get(unchecked.id) ?? 'not checked', exam),
      minutes: unchecked.minutes,
    }
  } else {
    lead = {
      kind: 'ask',
      reason: 'Nothing is due and nothing is waiting.',
    }
  }

  return {
    lead,
    ...(due ? { due } : {}),
    returns,
  }
}
