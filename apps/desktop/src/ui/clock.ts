import type { Clock } from '../app'

// The learner's own calendar day, so "yesterday" means their yesterday.
export function localDay(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

export function localClock(): Clock {
  const date = new Date()
  return { now: date.getTime(), day: localDay(date), id: () => crypto.randomUUID() }
}

// A day name, never a clock time: review days are the learner's own calendar days.
export function weekday(day: string) {
  return new Date(day + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })
}
