import type { Overview, StudyThread, Subject } from '../contracts'
import { rankToday, type TodayExam, type TodayInterrupted, type TodayPlan, type TodayStep } from '../learning'
import { isBeatComplete } from './beat'
import { guidance } from './guidance'
import { overviewOf, pathLevels } from './memory'
import { dueReview } from './review'
import { isPracticeCopy } from './saved'
import { slipDraftFor } from './slips'

// Today, as the app can see it: the path, the evidence, the parked steps, the review queue
// and the exam date, read from one subject and handed to the portable ranking in
// learning/today.ts. Everything is derived on the read — no field is written, and no teacher
// is asked. The card that renders it is lazy; this module is small and stays eager because
// Progress's one-line "Today: …" needs the same answer.

export type {
  TodayAction,
  TodayDue,
  TodayExam,
  TodayOffer,
  TodayPark,
  TodayPlan,
  TodayReturn,
  TodayStep,
} from '../learning'

// The soonest date the subject is working toward, labelled the way the learner wrote it.
// Every overview date counts, because a quiz, a midterm and a deadline all explain what is
// worth doing today; only the ranking decides which of them may outrank the queue. An exam
// already past goes quiet.
function nextExam(overview: Overview | undefined, day: string): TodayExam | undefined {
  const soonest = (overview?.dates ?? [])
    .filter((date) => date.date >= day)
    .toSorted((left, right) => left.date.localeCompare(right.date))[0]
  return soonest ? { day: soonest.date, label: soonest.label } : undefined
}

// A Beat the learner started and left before finishing, in the workspace. Its title follows
// the path step it belongs to when one does, so Continue names the topic the learner knows.
function interruptedBeat(data: Subject, steps: readonly TodayStep[]): TodayInterrupted | undefined {
  const active = data.threads.find((thread) => thread.id === data.active)
  const mod = [...(data.workspace?.modules ?? [])].reverse().find(
    (candidate) =>
      candidate.kind === 'activity' &&
      candidate.tool.kind === 'beat' &&
      !isPracticeCopy(candidate) &&
      !!candidate.work.beat &&
      Object.keys(candidate.work.beat).some((key) => key !== 'stage') &&
      !isBeatComplete(candidate.tool, candidate.work.beat),
  )
  if (!mod || mod.kind !== 'activity' || mod.tool.kind !== 'beat') return undefined
  const entry = active?.entries[mod.entryIndex ?? active.current]
  const step = steps.find((candidate) => candidate.id === (mod.topicId ?? entry?.topicId))
  return {
    title: step?.topic ?? mod.title,
    ...(step ? { stepId: step.id, task: step.task, minutes: step.minutes } : {}),
    moduleId: mod.id,
  }
}

// Opening a subject, or asking for /today: one lead action, one due count, the parked steps
// whose day has come, and at most the one watch-for draft still pending. The caller decides
// whether this session may show the offer yet; the plan itself is always the whole answer.
export function today(
  data: Subject,
  now: number,
  day: string,
  dayOf: (at: number) => string,
): TodayPlan {
  const { steps, next } = guidance(data)
  const due = dueReview(data, now, day, dayOf)
  const exam = nextExam(overviewOf(data), day)
  const interrupted = interruptedBeat(data, steps)
  const plan = rankToday(
    {
      steps,
      ...(next ? { next: next.id } : {}),
      levels: pathLevels(data, now),
      parked: data.parked ?? [],
      due: {
        dueToday: due.dueToday,
        backlog: due.backlog,
        estimateMinutes: due.estimateMinutes,
      },
      ...(exam ? { exam } : {}),
      ...(interrupted ? { interrupted } : {}),
    },
    day,
  )
  // The watch-for draft is this slice's only offer type. It is still an offer even when the
  // lead is something else; the card shows it under its one lead action.
  const draft = slipDraftFor(data)
  return draft ? { ...plan, offer: { kind: 'watch-for', draft } } : plan
}

// Whether two readings of the same subject would rank the same day. Today reads the path,
// the evidence, the parked steps, the queue, the deadline, the overview, the bank and the
// boards; it never reads the composer's draft, which every keystroke writes into the same
// journal. The room checks this before ranking again, so typing a message cannot re-rank the
// whole day.
export function sameTodayInputs(left: Subject, right: Subject): boolean {
  return (
    left === right ||
    (left.evidence === right.evidence &&
      left.keyDisputes === right.keyDisputes &&
      left.journey === right.journey &&
      left.topics === right.topics &&
      left.calibrating === right.calibrating &&
      left.parked === right.parked &&
      left.review === right.review &&
      left.deadline === right.deadline &&
      left.overview === right.overview &&
      left.bank === right.bank &&
      left.workspace === right.workspace &&
      left.struggles === right.struggles &&
      left.slipDismissals === right.slipDismissals &&
      left.active === right.active &&
      sameThreads(left.threads, right.threads))
  )
}

// A thread's identity as the ranking sees it: everything but the two fields the composer
// writes — `draft` and `nextDraft`. Everything else is compared by reference, so an edit
// elsewhere in the journal (a saved change, a new card) still counts as a change.
function sameThreads(left: readonly StudyThread[], right: readonly StudyThread[]): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  return left.every((thread, index) => {
    const other = right[index]
    return (
      !!other &&
      thread.id === other.id &&
      thread.name === other.name &&
      thread.entries === other.entries &&
      thread.approach === other.approach &&
      thread.returnTo === other.returnTo &&
      thread.activeHelp === other.activeHelp &&
      thread.current === other.current
    )
  })
}

// The lead's words live in app/todayLabels.ts so the lazy card and eager Progress line can
// keep them without pulling the ranking into the initial bundle.
