import type { Subject } from '../contracts'
import type { SessionSummary } from './session'

export * from './lesson'
export * from './history'
export * from './summary'
export * from './course'
export * from './materials'
export * from './exportTask'
export { runTurn } from '../agent'
export { reasons } from '../contracts'
export * from './studio'
export * from './guidance'
export * from './notebook'
export * from './folder'
export { activeExplanation, fitsWork } from './explanation'
export { impulse, sampling } from '../teaching-tools'
export * from './checkpoint'
export * from './memory'
export * from './bank'
export * from './bankModule'
export * from './localAnswer'
export * from './bankDrill'
export * from './review'
export * from './sheet'
export * from './spoilers'
export * from './turn'
export * from './brief'
export * from './profile'
export * from './workspace'
export * from './workspaceTurn'
export * from './beat'
export * from './saved'
export * from './palette'
export * from './packs'
export * from './access'
export * from './moduleChat'
export * from './contract'
export * from './slips'
export * from './todayLabels'
export type {
  TodayAction,
  TodayDue,
  TodayExam,
  TodayOffer,
  TodayPark,
  TodayPlan,
  TodayReturn,
  TodayStep,
} from './today'
// Today's ranking is loaded when a room mounts: a desktop sitting on the home screen does
// not pay for it, and the card and Progress share the one loaded module.
export function loadToday() {
  return import('./today')
}

// LA28's line is loaded when a visit ends, not with the room: the Subjects screen is its only
// reader, so the lazy edge lives here and the room's first paint does not pay for it.
// `sessionSummary` is deliberately not re-exported as a value, or the module would be part
// of the initial chunk again; the type erases at build, so it can be.
export type { SessionSummary } from './session'
export function leavingSummary(
  before: Subject,
  after: Subject,
  now: number,
  dayOf: (at: number) => string,
): Promise<SessionSummary | undefined> {
  return import('./session').then(({ sessionSummary }) => sessionSummary(before, after, now, dayOf))
}
