import { MathText } from './MathText'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { BankEntry, Item, SittingRun, Subject } from '../contracts'
import { sheetRule, sittingAllows, sittingTime } from '../app'

// A synthetic clock source for tests and simulations. A number is a fixed "now"; a function
// is read on every render and tick, so fake timers (vi.setSystemTime) or an advancing
// function both work. Callers that omit it use the real wall clock.
export type SittingClock = number | (() => number)

export type SittingQuestionsProps = {
  data: Subject
  sitting: SittingRun
  /** The served items, in sitting order. */
  items: Item[]
  answer(itemId: string, input: string): void
  flag(itemId: string, flagged?: boolean): void
  toggleClock(): void
  now?: SittingClock
}

function clockNow(now: SittingClock | undefined): number {
  if (typeof now === 'function') return now()
  return now ?? Date.now()
}

function clockText(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

function elapsedText(ms: number): string {
  return clockText(Math.floor(Math.max(0, ms) / 1000))
}

function remainingText(ms: number): string {
  // A countdown shows the second in progress until it has fully passed, so a freshly started
  // one-minute sitting reads 1:00 rather than 0:59.
  return clockText(Math.ceil(Math.max(0, ms) / 1000))
}

function permittedSheetEntries(data: Subject): BankEntry[] {
  if (!sheetRule(data).allowed) return []
  const ids = data.sheet?.entryIds ?? []
  if (!ids.length) return []
  const byId = new Map((data.bank ?? []).map((entry) => [entry.id, entry]))
  const entries: BankEntry[] = []
  for (const id of ids) {
    const entry = byId.get(id)
    if (!entry || entry.status !== 'confirmed') continue
    if (!sittingAllows(data, 'lookup', { entryId: id }).allowed) continue
    entries.push(entry)
  }
  return entries
}

export function SittingQuestions({
  data,
  sitting,
  items,
  answer,
  flag,
  toggleClock,
  now,
}: SittingQuestionsProps) {
  const [index, setIndex] = useState(0)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [, setTick] = useState(0)
  const questionHeading = useId()
  const clockRef = useRef<() => number>(() => clockNow(now))
  clockRef.current = () => clockNow(now)
  const current = clockRef.current()
  const time = sittingTime(sitting, current)
  const timed = sitting.timing.mode === 'timed'
  const timingKey =
    sitting.timing.mode === 'timed' ? `timed:${sitting.timing.minutes}` : 'untimed'
  const expired = time.expired
  const clockShown = sitting.clockVisible
  const flags = new Set(sitting.flags ?? [])

  useEffect(() => {
    setIndex(0)
    setSheetOpen(false)
  }, [sitting.id])

  // While the clock is shown, refresh every second. Hidden clocks still get a timeout at the
  // time limit so a timed sitting reaches time-up without revealing the countdown.
  useEffect(() => {
    if (!clockShown || expired) return
    const timer = window.setInterval(() => setTick((count) => count + 1), 1000)
    return () => window.clearInterval(timer)
  }, [clockShown, sitting.id, expired])

  useEffect(() => {
    if (!timed || expired) return
    let timer: number | undefined
    let cancelled = false
    const arm = () => {
      if (cancelled) return
      const at = clockRef.current()
      const left = sittingTime(sitting, at)
      if (left.expired || left.remainingMs === undefined) return
      const delay = left.remainingMs + Math.max(0, sitting.startedAt - at)
      timer = window.setTimeout(() => {
        if (cancelled) return
        setTick((count) => count + 1)
        // A timeout can fire before the clock reaches the deadline (timer coalescing or a
        // synthetic clock). Rearm until the sitting is truly expired.
        if (!sittingTime(sitting, clockRef.current()).expired) arm()
      }, Math.max(0, delay))
    }
    arm()
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [timed, sitting.id, sitting.startedAt, timingKey, expired])

  const sheetEntries = useMemo(() => permittedSheetEntries(data), [data])
  const safeIndex = Math.min(Math.max(0, index), Math.max(0, items.length - 1))
  const item = items[safeIndex]
  const total = sitting.itemIds.length || items.length
  const numberFor = (itemId: string, fallback: number) => {
    const at = sitting.itemIds.indexOf(itemId)
    return at >= 0 ? at + 1 : fallback
  }
  const position = item ? numberFor(item.id, safeIndex + 1) : 0
  const flagged = item ? flags.has(item.id) : false

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="study-line" style={{ justifyContent: 'flex-start', gap: 10 }}>
        <button
          type="button"
          className="outline"
          aria-pressed={clockShown}
          onClick={() => toggleClock()}
        >
          {clockShown ? 'Hide clock' : 'Show clock'}
        </button>
        {clockShown && (
          <p
            role="timer"
            data-time=""
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              margin: 0,
              color: 'var(--muted)',
              fontSize: '0.88rem',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {timed && <span>{`Time remaining ${remainingText(time.remainingMs ?? 0)}`}</span>}
            {timed && <span aria-hidden="true">·</span>}
            <span>{`Elapsed ${elapsedText(time.elapsedMs)}`}</span>
          </p>
        )}
        {sheetEntries.length > 0 && (
          <button
            type="button"
            className="outline"
            aria-expanded={sheetOpen}
            onClick={() => setSheetOpen((open) => !open)}
          >
            {sheetOpen ? 'Hide exam sheet' : 'Show exam sheet'}
          </button>
        )}
      </div>

      {expired && (
        <p role="alert" style={{ margin: 0, color: 'var(--clay)', fontWeight: 580 }}>
          Time is up. Submit your sitting.
        </p>
      )}

      {sheetOpen && sheetEntries.length > 0 && (
        <section
          aria-label="Exam sheet"
          style={{
            display: 'grid',
            gap: 10,
            padding: '12px 14px',
            border: '1px solid var(--line)',
            borderRadius: 8,
            background: 'var(--surface)',
          }}
        >
          <h2>Exam sheet</h2>
          <ul style={{ display: 'grid', gap: 10, margin: 0, paddingLeft: 18 }}>
            {sheetEntries.map((entry) => (
              <li key={entry.id}>
                <strong><MathText bareMath>{entry.title}</MathText></strong>
                <p style={{ margin: '2px 0 0', whiteSpace: 'pre-wrap' }}><MathText bareMath>{entry.body}</MathText></p>
                {entry.appliesWhen && (
                  <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.86rem' }}>
                    Applies when: <MathText bareMath>{entry.appliesWhen}</MathText>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!item ? (
        <p style={{ margin: 0 }}>No questions are available in this sitting.</p>
      ) : (
        <>
          <nav
            aria-label="Question navigation"
            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}
          >
            <button
              type="button"
              className="outline"
              disabled={safeIndex <= 0}
              onClick={() => setIndex(Math.max(0, safeIndex - 1))}
            >
              Previous question
            </button>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {items.map((entry, at) => {
                const number = numberFor(entry.id, at + 1)
                const isCurrent = at === safeIndex
                const isFlagged = flags.has(entry.id)
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={isCurrent ? 'primary' : 'outline'}
                    aria-label={`Question ${number}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    title={isFlagged ? 'Flagged' : undefined}
                    data-flagged={isFlagged ? 'true' : undefined}
                    onClick={() => setIndex(at)}
                  >
                    {number}
                    {isFlagged && <span aria-hidden="true"> •</span>}
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              className="outline"
              disabled={safeIndex >= items.length - 1}
              onClick={() => setIndex(Math.min(items.length - 1, safeIndex + 1))}
            >
              Next question
            </button>
          </nav>

          <article aria-labelledby={questionHeading} style={{ display: 'grid', gap: 12 }}>
            <h2 id={questionHeading}>{`Question ${position} of ${total}`}</h2>
            <p
              className="review-question"
              style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
            >
              <MathText bareMath>{item.stem}</MathText>
            </p>
            <label style={{ display: 'grid', gap: 4 }}>
              <span>{`Answer question ${position}`}</span>
              <textarea
                aria-label={`Answer question ${position}`}
                data-answer-field=""
                rows={4}
                maxLength={8000}
                value={sitting.answers?.[item.id]?.input ?? ''}
                disabled={expired}
                placeholder={expired ? 'Time is up.' : 'Type your answer'}
                onChange={(event) => {
                  if (expired) return
                  answer(item.id, event.target.value)
                }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={flagged}
                disabled={expired}
                onChange={(event) => {
                  if (expired) return
                  flag(item.id, event.target.checked)
                }}
              />
              <span>{`Flag question ${position}`}</span>
            </label>
          </article>
        </>
      )}
    </div>
  )
}
