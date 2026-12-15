import { useEffect, useId, useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import type { TodayPlan, TodayReturn } from '../app'
import { reviewLeadLabel, todayLeadLabel } from '../app'
import { MathText } from './MathText'
import './today.css'

// The Today card (X16): one large primary action with its why-now in plain words. The due
// review, parked steps, at most one offer and Ask are behind a small Other options
// disclosure, so the desk has one obvious first thing on it. Everything it shows is derived
// from the subject in memory; the card never messages the teacher and never writes evidence.
// It is lazy-loaded, so a subject that never opens it never pays for it.
export type TodayActions = {
  plan: TodayPlan
  /**
   * The one watch-for draft this session may show, or none. The room owns the session flag,
   * so Today and Progress can never offer two in one visit.
   */
  offer?: { text: string; count: number }
  /** Starts whatever the ranking leads with: reviews, a step, a continue, a resume, or Ask. */
  onLead: () => void
  onReviews: () => void
  onResume: (item: TodayReturn) => void
  onKeepOffer: () => void
  onNotNow: () => void
  onNever: () => void
  /** Focuses the composer; it never sends anything. */
  onAsk: () => void
  onDismiss: () => void
  /**
   * Whether the lead may take focus when the card opens: true for an empty composer, so
   * Enter starts the lead. A saved draft keeps the composer, where Enter sends it instead.
   */
  focusLead: boolean
  /** Take focus from a learner-chosen field too, for an explicit /today with an empty composer. */
  forceLeadFocus?: boolean
}

// One line of the reward: the suggested watch-for note, with the three answers the slips
// feature already defines. It is a suggestion, never a note added for the learner.
export function TodayCard({
  plan,
  offer,
  onLead,
  onReviews,
  onResume,
  onKeepOffer,
  onNotNow,
  onNever,
  onAsk,
  onDismiss,
  focusLead,
  forceLeadFocus,
}: TodayActions) {
  const lead = useRef<HTMLButtonElement>(null)
  const heading = useId()
  // The room hands a new callback each render; the window listener reads the latest one
  // without being torn down and rebuilt on every keystroke elsewhere in the room.
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  // The lead action holds focus, so Enter starts it and Tab reaches Other options. On open it
  // only takes focus from the page itself (body/null), never from a control the learner already
  // chose; an explicit /today with an empty composer can force it, including after mount. The
  // open-time setting is read once: emptying a composer later must not pull focus out of it.
  const focusOnOpen = useRef(focusLead)
  const wasForced = useRef(false)
  useEffect(() => {
    if (forceLeadFocus) {
      if (!wasForced.current) lead.current?.focus()
      wasForced.current = true
      return
    }
    wasForced.current = false
    if (!focusOnOpen.current) return
    const active = document.activeElement
    const free = !active || active === document.body || active === document.documentElement
    if (free) lead.current?.focus()
  }, [forceLeadFocus])
  // Escape dismisses the card from anywhere, including while the composer holds focus after
  // /today. A dialog, the palette or a card's own chat keeps its Escape for itself, and a
  // field that already handled the key is left alone.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      if (document.querySelector('dialog[open], .bank-lookup')) return
      if (event.target instanceof Element && event.target.closest('[role="dialog"], .module-chat')) return
      event.preventDefault()
      dismiss.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const leadAction = plan.lead
  // The lead's own estimate. Reviews carry the queue's; a step, a continue or a resume carries
  // the path's; Ask has none, and a missing one is omitted rather than guessed.
  const minutes =
    leadAction.kind === 'reviews'
      ? plan.due?.estimateMinutes
      : leadAction.kind === 'step' || leadAction.kind === 'continue' || leadAction.kind === 'resume'
        ? leadAction.minutes
        : undefined
  // The lead already resumes the first return, so the list holds the rest, never a duplicate.
  const returned =
    leadAction.kind === 'resume' ? plan.returns.filter((item) => item.id !== leadAction.parkId) : plan.returns
  const waiting = plan.due ? Math.max(0, plan.due.backlog - plan.due.dueToday) : 0
  const dueOption = !!plan.due && leadAction.kind !== 'reviews'
  const waitingLine = waiting > 0
  const hasOther = dueOption || waitingLine || returned.length > 0 || !!offer || leadAction.kind !== 'ask'
  return (
    <article
      className="today-card"
      role="region"
      aria-labelledby={heading}
    >
      <header className="today-head">
        <h2 id={heading}>Today</h2>
        <button type="button" className="today-close" aria-label="Close Today" onClick={onDismiss}>
          Close
        </button>
      </header>
      <button ref={lead} type="button" className="primary today-lead" onClick={onLead}>
        <span className="today-lead-name">
          <MathText>{todayLeadLabel(plan)}</MathText>
        </span>
        {minutes !== undefined && minutes > 0 && <span data-time> · ~{minutes} min</span>}
        <ArrowRight className="today-lead-arrow" aria-hidden="true" />
      </button>
      <p className="today-reason">{leadAction.reason}</p>

      {hasOther && (
        <details className="today-more">
          <summary
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              const details = event.currentTarget.parentElement
              if (details instanceof HTMLDetailsElement) details.open = !details.open
            }}
          >
            Other options
          </summary>
          <div className="today-more-body">
            {dueOption && plan.due && (
              <p className="today-due">
                <button type="button" className="suggestion today-reviews" onClick={onReviews}>
                  {reviewLeadLabel(plan.due)}
                  {plan.due.estimateMinutes > 0 && (
                    <span data-time> · ~{plan.due.estimateMinutes} min</span>
                  )}
                </button>
                {waiting > 0 && <span className="today-waiting"> · {waiting} more waiting</span>}
              </p>
            )}

            {waitingLine && !dueOption && plan.due && (
              <p className="today-due today-waiting">
                {waiting} more waiting after today’s {plan.due.dueToday}
              </p>
            )}

            {returned.length > 0 && (
              <ul className="today-returns" aria-label="Steps and work to come back to">
                {returned.map((item) => (
                  <li key={item.id}>
                    <span className="today-return-name">
                      <MathText>{item.title}</MathText>
                      <small>{item.reason}</small>
                    </span>
                    <span className="today-return-when" data-time>
                      back {item.returnBy}
                    </span>
                    <button type="button" className="suggestion" onClick={() => onResume(item)}>
                      Resume
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {offer && (
              <div className="today-offer">
                <p>
                  Suggested: {offer.text.replace(/^Watch for:\s*/, 'Watch for ')} ({offer.count} times)
                </p>
                <span className="today-offer-actions">
                  <button type="button" className="suggestion" onClick={onKeepOffer}>
                    Keep
                  </button>
                  <button type="button" className="suggestion" onClick={onNotNow}>
                    Not now
                  </button>
                  <button type="button" className="suggestion" onClick={onNever}>
                    Don&apos;t suggest again
                  </button>
                </span>
              </div>
            )}

            {/* When nothing is left, Ask is the lead itself; one action never appears twice. */}
            {leadAction.kind !== 'ask' && (
              <button type="button" className="suggestion today-ask" onClick={onAsk}>
                Ask for something new <ArrowRight aria-hidden="true" />
              </button>
            )}
          </div>
        </details>
      )}
    </article>
  )
}
