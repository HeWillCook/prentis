import type { Overview, Subject } from '../contracts'
import { rankToday, type TodayExam, type TodayPlan } from '../learning'
import { guidance } from './guidance'
import { overviewOf, pathLevels } from './memory'
import { dueReview } from './review'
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
  TodayLevel,
  TodayOffer,
  TodayPark,
  TodayPlan,
  TodayReturn,
  TodayStep,
} from '../learning'

// The soonest date the subject is working toward, labelled the way the learner wrote it.
// Every overview date counts, because a quiz, a midterm and a deadline all change what is
// worth doing today; the label says which one it is. An exam already past goes quiet.
function nextExam(overview: Overview | undefined, day: string): TodayExam | undefined {
  const soonest = (overview?.dates ?? [])
    .filter((date) => date.date >= day)
    .toSorted((left, right) => left.date.localeCompare(right.date))[0]
  return soonest ? { day: soonest.date, label: soonest.label } : undefined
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
        ceiling: due.ceiling,
      },
      ...(exam ? { exam } : {}),
    },
    day,
  )
  // The watch-for draft is this slice's only offer type. It is still an offer even when the
  // lead is something else; the card shows it under its one lead action.
  const draft = slipDraftFor(data)
  return draft ? { ...plan, offer: { kind: 'watch-for', draft } } : plan
}

// The one-line name of the lead, shared by the card's primary button and Progress's
// "Today: …" line, so the two can never describe the same recommendation differently.
export function todayLeadLabel(plan: TodayPlan): string {
  if (plan.lead.kind === 'reviews') {
    return plan.due ? 'Review · ' + reviewCountLabel(plan.due) : 'Start reviews'
  }
  if (plan.lead.kind === 'ask') return 'Ask for something new'
  return plan.lead.title
}

// The review line's count, worded honestly when the ceiling holds items back: the queue
// serves a day at a time and the rest stay waiting, never hidden.
export function reviewCountLabel(due: { dueToday: number; backlog: number }): string {
  return due.backlog > due.dueToday
    ? `${due.dueToday} today · ${due.backlog - due.dueToday} waiting`
    : `${due.dueToday} due`
}
