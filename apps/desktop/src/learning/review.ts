import type { Progress } from './progress'

export type Calendar = {
  addDays(at: number, days: number): number
  exam?: number
}

export function suggestReview({ latest, freshCheck }: Progress, calendar: Calendar) {
  if (!latest) return null
  const assisted = latest.assisted || latest.revealed
  const reason = freshCheck ? 'Check the reasoning on a fresh example.'
    : assisted ? 'Try without the earlier help.' : 'Check what you remember after a break.'
  const at = calendar.addDays(latest.at, assisted || freshCheck ? 1 : 3)
  if (calendar.exam && calendar.exam > latest.at && calendar.exam < at) {
    return { at: calendar.exam, reason: 'Review sooner because of your exam.' }
  }
  return { at, reason }
}
