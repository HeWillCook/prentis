import type { TodayPlan } from '../learning'

// The words Today shows without the ranking itself: small, eager helpers shared by the
// card (lazy) and Progress's "Today: …" line.

// The review line's count, worded honestly when the ceiling holds items back: the queue
// serves a day at a time and the rest stay waiting, never hidden.
export function reviewCountLabel(due: { dueToday: number; backlog: number }): string {
  return due.backlog > due.dueToday
    ? `${due.dueToday} today · ${due.backlog - due.dueToday} waiting`
    : `${due.dueToday} due`
}

// The review action's words: a verb and the thing, with Today's ceiling count rather than a
// bare "due" total. The backlog is said separately wherever it matters.
export function reviewLeadLabel(due: { dueToday: number }): string {
  const count = due.dueToday
  return `Review ${count} ${count === 1 ? 'item' : 'items'}`
}

// The one-line name of the lead, shared by the card's primary button and Progress's
// "Today: …" line, so the two can never describe the same recommendation differently.
export function todayLeadLabel(plan: TodayPlan): string {
  if (plan.lead.kind === 'reviews') return plan.due ? reviewLeadLabel(plan.due) : 'Start reviews'
  if (plan.lead.kind === 'ask') return 'Ask for something new'
  if (plan.lead.kind === 'resume') return 'Resume: ' + plan.lead.title
  if (plan.lead.kind === 'continue') return 'Continue: ' + plan.lead.title
  return 'Start: ' + plan.lead.title
}
