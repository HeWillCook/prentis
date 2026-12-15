import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import type { TodayPlan, TodayReturn } from '../app'
import { reviewLeadLabel, todayLeadLabel } from '../app'
import { MathText } from './MathText'
import './today.css'

// The Today card (X16): one large primary action with its why-now in plain words. The due
// review, parked steps, at most one offer and Ask are behind a small Other options
// disclosure, so the desk has one obvious first thing on it. Everything it shows is derived
// from the subject in memory; the card never messages the teacher and never writes evidence.
// It is lazy-loaded, so a subject that never opens it never pays for it. Over open cards the
// same plan condenses into one slim bar above the desk, with the same Other options content.
export type TodayActions = {
  plan?: TodayPlan
  /**
   * The one watch-for draft this session may show, or none. The room owns the session flag,
   * so Today and Progress can never offer two in one visit.
   */
  offer?: { text: string; count: number }
  /** Starts whatever the ranking leads with: reviews, a step, a continue, a resume, or Ask. */
  onLead?: () => void
  onReviews?: () => void
  onResume?: (item: TodayReturn) => void
  onKeepOffer?: () => void
  onNotNow?: () => void
  onNever?: () => void
  /** Focuses the composer; it never sends anything. */
  onAsk?: () => void
  onDismiss?: () => void
  /**
   * Whether the lead may take focus when the card opens: true for an empty composer, so
   * Enter starts the lead. A saved draft keeps the composer, where Enter sends it instead.
   */
  focusLead?: boolean
  /** Take focus from a learner-chosen field too, for an explicit /today with an empty composer. */
  forceLeadFocus?: boolean
  /** A monotonically increasing request (from /today) to focus the lead again. */
  focusRequest?: number
  /** Lets the room clear its pending focus request after the lead took focus. */
  onFocusServed?: () => void
  /** The ranking or card chunk failed to load: show a plain Retry instead of loading forever. */
  failed?: boolean
  retry?: () => void
  variant?: 'card' | 'bar'
  /** Wrap the full card in the room's centred shell and error boundary (the desk slot). */
  frame?: boolean
}

function leadMinutes(plan: TodayPlan): number | undefined {
  const leadAction = plan.lead
  return leadAction.kind === 'reviews'
    ? plan.due?.estimateMinutes
    : leadAction.kind === 'step' || leadAction.kind === 'continue' || leadAction.kind === 'resume'
      ? leadAction.minutes
      : undefined
}

function hasOtherOptions(plan: TodayPlan, offer: TodayActions['offer']): boolean {
  const leadAction = plan.lead
  const returned =
    leadAction.kind === 'resume' ? plan.returns.filter((item) => item.id !== leadAction.parkId) : plan.returns
  const waiting = plan.due ? Math.max(0, plan.due.backlog - plan.due.dueToday) : 0
  const dueOption = !!plan.due && leadAction.kind !== 'reviews'
  return (
    dueOption ||
    (!!plan.due && waiting > 0) ||
    returned.length > 0 ||
    !!offer ||
    leadAction.kind !== 'ask'
  )
}

// The same disclosure body on both the full card and the slim bar: due review when it is
// not the lead, anything waiting after today, every returned park and stale Beat, the one
// session offer, and Ask when it is not the lead itself.
function TodayOptions({
  plan,
  offer,
  onReviews,
  onResume,
  onKeepOffer,
  onNotNow,
  onNever,
  onAsk,
}: Pick<TodayActions, 'plan' | 'offer' | 'onReviews' | 'onResume' | 'onKeepOffer' | 'onNotNow' | 'onNever' | 'onAsk'> & {
  plan: TodayPlan
}) {
  const leadAction = plan.lead
  // The lead already resumes the first return, so the list holds the rest, never a duplicate.
  const returned =
    leadAction.kind === 'resume' ? plan.returns.filter((item) => item.id !== leadAction.parkId) : plan.returns
  const waiting = plan.due ? Math.max(0, plan.due.backlog - plan.due.dueToday) : 0
  const dueOption = !!plan.due && leadAction.kind !== 'reviews'
  const waitingLine = waiting > 0
  return (
    <>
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
          {returned.map((item) => {
            const when = item.leftDay
              ? `left ${item.leftDay}`
              : item.id.startsWith('beat:')
                ? 'left earlier'
                : item.returnBy
                  ? `back ${item.returnBy}`
                  : ''
            return (
              <li key={item.id}>
                <span className="today-return-name">
                  <MathText>{item.title}</MathText>
                  <small>{item.reason}</small>
                </span>
                {when && (
                  <span className="today-return-when" data-time>
                    {when}
                  </span>
                )}
                <button type="button" className="suggestion" onClick={() => onResume?.(item)}>
                  Resume
                </button>
              </li>
            )
          })}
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
    </>
  )
}

export function TodayCard(props: TodayActions) {
  const {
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
    focusLead = false,
    forceLeadFocus = false,
    focusRequest,
    onFocusServed,
    failed = false,
    retry,
    variant = 'card',
    frame = false,
  } = props
  const lead = useRef<HTMLButtonElement>(null)
  const rootRef = useRef<HTMLElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)
  const lastInside = useRef<HTMLElement | null>(null)
  const heading = useId()
  const optionsId = useId()
  const [barOpen, setBarOpen] = useState(false)
  const barOpenRef = useRef(false)
  barOpenRef.current = barOpen
  const [placement, setPlacement] = useState<'up' | 'down'>('down')
  const [optionsMaxHeight, setOptionsMaxHeight] = useState<number>()
  const hasOther = plan ? hasOtherOptions(plan, offer) : false
  // The room hands a new callback each render; the window listener reads the latest one
  // without being torn down and rebuilt on every keystroke elsewhere in the room.
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  // The lead action holds focus on the full card, so Enter starts it and Tab reaches Other
  // options. On open it only takes focus from the page itself (body/null), never from a
  // control the learner already chose; an explicit /today with an empty composer can force
  // it, including after mount. The bar never takes focus on open: the learner may be typing.
  const focusOnOpen = useRef(focusLead)
  const opened = useRef(false)
  const wasForced = useRef(false)
  useEffect(() => {
    if (forceLeadFocus) {
      if (!wasForced.current && lead.current) {
        lead.current.focus()
        wasForced.current = true
      }
      return
    }
    wasForced.current = false
    if (!focusOnOpen.current || opened.current) return
    const active = document.activeElement
    const free = !active || active === document.body || active === document.documentElement
    if (free) {
      if (!lead.current) return
      lead.current.focus()
    }
    opened.current = true
  })
  // /today bumps a request: focus the lead again even if it was already shown once. A request
  // made before the lead mounted still lands, and a later plain mount never steals focus.
  const lastFocus = useRef(0)
  useEffect(() => {
    if (!focusRequest || focusRequest <= lastFocus.current) return
    lastFocus.current = focusRequest
    if (lead.current) {
      lead.current.focus()
      onFocusServed?.()
    }
  }, [focusRequest, onFocusServed])
  // Escape closes the bar's popover first and returns focus to Other options; a second
  // Escape dismisses Today from anywhere, including while the composer holds focus after
  // /today. A dialog, the palette or a card's own chat keeps its Escape for itself, and a
  // field that already handled the key is left alone.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      if (document.querySelector('dialog[open], .bank-lookup')) return
      if (event.target instanceof Element && event.target.closest('[role="dialog"], .module-chat')) return
      if (barOpenRef.current) {
        event.preventDefault()
        setBarOpen(false)
        moreRef.current?.focus()
        return
      }
      event.preventDefault()
      dismiss.current?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // A click outside the open bar popover closes it; its own buttons keep it open.
  useEffect(() => {
    if (!barOpen) return
    const onDown = (event: Event) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (optionsRef.current?.contains(target) || moreRef.current?.contains(target)) return
      setBarOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('mousedown', onDown)
    }
  }, [barOpen])
  // The popover opens down into the desk or up over the bar whichever keeps it clear of
  // the composer and inside the window, and is capped to that side's room on short windows.
  useEffect(() => {
    if (!barOpen) {
      setOptionsMaxHeight(undefined)
      return
    }
    const place = () => {
      const bar = rootRef.current
      if (!bar) return
      const rect = bar.getBoundingClientRect()
      if (!rect.height || !rect.width) return
      const composer =
        document.querySelector<HTMLElement>('.study-compose .question-form') ??
        document.querySelector<HTMLElement>('.study-compose')
      const composerRect = composer?.getBoundingClientRect()
      const gap = 8
      const viewport = window.innerHeight || document.documentElement.clientHeight || 0
      const bottomLimit =
        composerRect && composerRect.height > 0 && composerRect.top > rect.top
          ? Math.min(viewport || composerRect.top, composerRect.top - gap)
          : (viewport || rect.bottom + 420) - gap
      const below = Math.max(0, bottomLimit - rect.bottom)
      const above = Math.max(0, rect.top - gap)
      const up = below < 140 && above > below
      setPlacement(up ? 'up' : 'down')
      setOptionsMaxHeight(Math.floor(Math.min(420, up ? above : below)))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [barOpen])
  useEffect(() => {
    if (!hasOther && barOpen) setBarOpen(false)
  }, [hasOther, barOpen])
  // Whenever a focused control inside Today disappears (an offer button after an answer,
  // the popover closing, a disclosure going away), focus moves to the next sensible control
  // in Today or to the composer, never body.
  const recoverFocus = () => {
    const root = rootRef.current
    if (!root) return
    const next = root.querySelector<HTMLElement>('.today-bar-more, .today-more > summary')
    if (next && !next.hasAttribute('disabled')) {
      next.focus()
      return
    }
    if (lead.current && lead.current.isConnected) {
      lead.current.focus()
      return
    }
    const composer = document.querySelector<HTMLTextAreaElement>(
      '.study-compose textarea, textarea[aria-label="Ask the teacher"]',
    )
    composer?.focus()
  }
  const trackFocus = (event: { target: EventTarget | null }) => {
    if (event.target instanceof HTMLElement) lastInside.current = event.target
  }
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const active = document.activeElement
    if (active instanceof HTMLElement && root.contains(active)) {
      lastInside.current = active
      return
    }
    const previous = lastInside.current
    lastInside.current = null
    if (!previous || previous.isConnected) return
    if (active && active !== document.body && active !== document.documentElement) return
    recoverFocus()
  })

  let content: ReactNode = null
  if (failed) {
    content =
      variant === 'bar' ? (
        <div ref={(el) => { rootRef.current = el }} onFocusCapture={trackFocus} className="today-bar today-bar-error" role="region" aria-label="Today">
          <p className="today-reason">Today couldn&#39;t load.</p>
          <button type="button" className="suggestion" onClick={() => retry?.()}>
            Retry
          </button>
          <button type="button" className="today-close" aria-label="Close Today" onClick={onDismiss}>
            Close
          </button>
        </div>
      ) : (
        <article ref={rootRef} onFocusCapture={trackFocus} className="today-card" role="region" aria-label="Today">
          <header className="today-head">
            <h2>Today</h2>
            <button type="button" className="today-close" aria-label="Close Today" onClick={onDismiss}>
              Close
            </button>
          </header>
          <p className="today-reason">Today couldn&#39;t load.</p>
          <button type="button" className="suggestion" onClick={() => retry?.()}>
            Retry
          </button>
        </article>
      )
  } else if (!plan) {
    content = frame ? (
      <p className="practice-loading" role="status">Opening Today…</p>
    ) : null
  } else {
    const leadAction = plan.lead
    const minutes = leadMinutes(plan)
    const leadLabel = todayLeadLabel(plan)
    if (variant === 'bar') {
      content = (
        <section ref={rootRef} onFocusCapture={trackFocus} className="today-bar" role="region" aria-label="Today">
          <div className="today-bar-row">
            <button
              ref={lead}
              type="button"
              className="primary today-lead today-bar-lead"
              title={leadLabel}
              onClick={onLead}
            >
              <span className="today-lead-name">
                <MathText>{leadLabel}</MathText>
              </span>
              {minutes !== undefined && minutes > 0 && <span data-time> · ~{minutes} min</span>}
            </button>
            <span className="today-reason today-bar-reason">{leadAction.reason}</span>
            {hasOther && (
              <button
                ref={moreRef}
                type="button"
                className="today-bar-more"
                aria-expanded={barOpen}
                aria-controls={optionsId}
                onClick={() => setBarOpen((open) => !open)}
              >
                Other options
              </button>
            )}
            {hasOther && barOpen && (
              <div
                ref={optionsRef}
                id={optionsId}
                className={'today-bar-options' + (placement === 'up' ? ' up' : '')}
                role="region"
                aria-label="Other options"
                style={optionsMaxHeight !== undefined ? { maxHeight: `${optionsMaxHeight}px` } : undefined}
              >
                <div className="today-more-body">
                  <TodayOptions
                    plan={plan}
                    offer={offer}
                    onReviews={onReviews}
                    onResume={onResume}
                    onKeepOffer={onKeepOffer}
                    onNotNow={onNotNow}
                    onNever={onNever}
                    onAsk={onAsk}
                  />
                </div>
              </div>
            )}
            <button type="button" className="today-close" aria-label="Close Today" onClick={onDismiss}>
              Close
            </button>
          </div>
        </section>
      )
    } else {
      content = (
        <article
          ref={rootRef}
          onFocusCapture={trackFocus}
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
          <button ref={lead} type="button" className="primary today-lead" title={leadLabel} onClick={onLead}>
            <span className="today-lead-name">
              <MathText>{leadLabel}</MathText>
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
                <TodayOptions
                  plan={plan}
                  offer={offer}
                  onReviews={onReviews}
                  onResume={onResume}
                  onKeepOffer={onKeepOffer}
                  onNotNow={onNotNow}
                  onNever={onNever}
                  onAsk={onAsk}
                />
              </div>
            </details>
          )}
        </article>
      )
    }
  }
  if (!frame) return content
  return <div className="today-shell">{content}</div>
}

// A named entrance for the slim bar above open cards, sharing TodayCard's plan and options.
export function TodayBar(props: Omit<TodayActions, 'variant'>) {
  return <TodayCard {...props} variant="bar" />
}
