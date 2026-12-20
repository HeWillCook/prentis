import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  activeSitting,
  examDate,
  selectFreshItems,
  startSitting,
} from '../app'
import { maxSittingItems, type SittingTiming, type Subject } from '../contracts'
import { localClock } from './clock'

export type SittingSetupProps = {
  busy?: boolean
  data: Subject
  edit: (next: Subject) => void
  close: () => void
  /** A practice exam's questions, in its order (ADR 0017). Absent builds from fresh items. */
  itemIds?: readonly string[]
}

// The parent supplies the surface: a modal in the room and an inline panel in the visual
// lab. This form never starts on mount; it reads the same gates as startSitting, asks the
// learner to choose the count and optional limit, and only writes a sitting on Start.
export function SittingSetup({ data, edit, close, busy = false, itemIds }: SittingSetupProps) {
  const baseId = useId()
  const requirementsId = `${baseId}-requirements`
  const countId = `${baseId}-count`
  const countNoteId = `${baseId}-count-note`
  const minutesId = `${baseId}-minutes`
  const minutesNoteId = `${baseId}-minutes-note`
  const timingName = `${baseId}-timing`

  const fresh = useMemo(() => (itemIds ? [...itemIds] : selectFreshItems(data)), [data, itemIds])
  const poolCount = fresh.length
  const available = Math.min(poolCount, maxSittingItems)
  const date = examDate(data)
  const active = activeSitting(data)
  const previous = data.sitting && data.sitting.status !== 'active' ? data.sitting : undefined
  const previousHasResults = !!previous?.results

  const [count, setCount] = useState(() => (available > 0 ? String(available) : ''))
  const [timed, setTimed] = useState(false)
  const [minutes, setMinutes] = useState('50')
  const [confirming, setConfirming] = useState(false)
  const [problem, setProblem] = useState<string>()
  const startButton = useRef<HTMLButtonElement>(null)
  const keepButton = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)

  // If the subject gains or loses items while the panel stays open, keep the default count
  // valid rather than leaving a stale number that the gate would refuse.
  useEffect(() => {
    setCount((current) => {
      if (!current) return available > 0 ? String(available) : ''
      const parsed = Number(current)
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= available) return current
      return available > 0 ? String(available) : ''
    })
  }, [available])

  useEffect(() => {
    if (confirming) keepButton.current?.focus()
    else if (wasConfirming.current) startButton.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  const countNumber = Number(count.trim())
  const countProblem =
    itemIds || available === 0
      ? undefined
      : !count.trim() || !Number.isInteger(countNumber) || countNumber < 1
        ? 'A sitting needs at least one item.'
        : countNumber > maxSittingItems
          ? `A sitting holds at most ${maxSittingItems} items.`
          : countNumber > available
            ? `Not enough items for a sitting: found ${available}, need ${countNumber}.`
            : undefined

  const minuteNumber = Number(minutes.trim())
  const minuteProblem =
    timed && (!minutes.trim() || !Number.isInteger(minuteNumber) || minuteNumber < 1 || minuteNumber > 600)
      ? 'A timed sitting needs a whole number of minutes from 1 to 600.'
      : undefined

  const blocked =
    busy || !!active || !date || available === 0 || !!countProblem || !!minuteProblem

  function touched() {
    setProblem(undefined)
    setConfirming(false)
  }

  function begin() {
    if (blocked) return
    setProblem(undefined)
    if (previous && !confirming) {
      setConfirming(true)
      return
    }
    const timing: SittingTiming =
      timed ? { mode: 'timed', minutes: minuteNumber } : { mode: 'untimed' }
    const result = startSitting(
      data,
      localClock(),
      itemIds ? { timing, itemIds: [...itemIds], busy } : { timing, size: countNumber, busy },
    )
    if (result.reason || !result.sitting) {
      setProblem(result.reason ?? 'The sitting could not start.')
      setConfirming(false)
      return
    }
    edit(result.data)
    close()
  }

  const itemWord = poolCount === 1 ? 'item' : 'items'
  const previousKind = previousHasResults ? 'results' : 'sitting'
  const previousWarning = previousHasResults
    ? 'Starting a new sitting replaces the last sitting and its results. This cannot be undone.'
    : 'Starting a new sitting replaces the last sitting record and its saved answers. This cannot be undone.'

  return (
    <section className="sitting-setup" aria-label="Sitting setup" style={{ display: 'grid', gap: 12 }}>
      <section aria-labelledby={requirementsId} style={{ display: 'grid', gap: 6 }}>
        <h3 id={requirementsId}>Requirements</h3>
        <ul
          aria-label="Sitting requirements"
          style={{ display: 'grid', gap: 4, margin: 0, paddingLeft: 18 }}
        >
          <li data-met={!!date}>
            <strong>Exam date:</strong>{' '}
            <span>
              {date
                ? `set for ${date}.`
                : 'Set an exam date in the class contract before starting a sitting.'}
            </span>
          </li>
          <li data-met={available > 0}>
            <strong>Items:</strong>{' '}
            <span>
              {available > 0
                ? `${poolCount} ${itemWord} ready${poolCount > maxSittingItems ? `, up to ${maxSittingItems} per sitting.` : '.'}`
                : 'A sitting needs at least one item.'}
            </span>
          </li>
          {busy && <li role="status">Wait for the current reply to finish.</li>}
          {active && (
            <li data-met={false}>
              <strong>Sitting:</strong> <span>A sitting is already in progress.</span>
            </li>
          )}
        </ul>
      </section>

      {itemIds ? (
        <p style={{ margin: 0 }}>
          Every question from this exam, in its order. After you submit, you mark each answer, checking its key first.
        </p>
      ) : (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 12 }}>
        <label htmlFor={countId} style={{ display: 'grid', gap: 4, margin: 0, width: 150 }}>
          <span>Question count</span>
          <input
            id={countId}
            type="number"
            min={1}
            max={Math.max(available, 1)}
            step={1}
            value={count}
            disabled={available === 0 || !!active}
            aria-invalid={countProblem ? true : undefined}
            aria-describedby={countNoteId}
            onChange={(event) => {
              touched()
              setCount(event.target.value)
            }}
            style={{
              width: '100%',
              padding: '7px 9px',
              border: '1px solid var(--border)',
              borderRadius: 6,
              background: 'var(--surface)',
            }}
          />
        </label>
        <small id={countNoteId} style={{ marginBottom: 6 }}>
          {countProblem ??
            (available > 0
              ? `${available} ${available === 1 ? 'question' : 'questions'} ready${
                  poolCount > maxSittingItems ? ` (maximum ${maxSittingItems} per sitting)` : ''
                }.`
              : 'No items are ready.')}
        </small>
      </div>
      )}

      <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        <legend style={{ padding: 0, fontWeight: 630 }}>Timing</legend>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <input
              type="radio"
              name={timingName}
              checked={!timed}
              onChange={() => {
                touched()
                setTimed(false)
              }}
            />
            <span>Untimed</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <input
              type="radio"
              name={timingName}
              checked={timed}
              onChange={() => {
                touched()
                setTimed(true)
              }}
            />
            <span>Timed</span>
          </label>
        </div>
        {timed && (
          <>
            <label htmlFor={minutesId} style={{ display: 'grid', gap: 4, margin: 0, width: 190 }}>
              <span>Time limit (minutes)</span>
              <input
                id={minutesId}
                type="number"
                min={1}
                max={600}
                step={1}
                value={minutes}
                aria-invalid={minuteProblem ? true : undefined}
                aria-describedby={minuteProblem ? minutesNoteId : undefined}
                onChange={(event) => {
                  touched()
                  setMinutes(event.target.value)
                }}
                style={{
                  width: '100%',
                  padding: '7px 9px',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  background: 'var(--surface)',
                }}
              />
            </label>
            {minuteProblem && (
              <small id={minutesNoteId} style={{ color: 'var(--amber)' }}>
                {minuteProblem}
              </small>
            )}
          </>
        )}
        <small>The clock starts hidden. You can show it during the sitting.</small>
      </fieldset>

      <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.85rem' }}>
        Starting shelves open cards and turns help off: hints, chat and bank edits are
        unavailable. Only entries on your saved exam sheet can be looked up.
      </p>

      {problem && (
        <p role="alert" style={{ margin: 0 }}>
          {problem}
        </p>
      )}

      {confirming && previous ? (
        <div
          role="alert"
          style={{
            display: 'grid',
            gap: 8,
            padding: '8px 10px',
            borderLeft: '2px solid var(--clay)',
          }}
        >
          <p style={{ margin: 0 }}>{previousWarning}</p>
          <div className="study-line" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="outline"
              ref={keepButton}
              onClick={() => {
                setConfirming(false)
                setProblem(undefined)
              }}
            >
              {previousHasResults ? 'Keep results' : 'Keep sitting'}
            </button>
            <button
              type="button"
              className="primary"
              disabled={blocked}
              onClick={begin}
            >
              {previousHasResults ? 'Replace results and start' : 'Replace sitting and start'}
            </button>
          </div>
        </div>
      ) : (
        <div className="study-line" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="outline" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            ref={startButton}
            disabled={blocked}
            onClick={begin}
          >
            Start sitting
          </button>
        </div>
      )}
    </section>
  )
}
