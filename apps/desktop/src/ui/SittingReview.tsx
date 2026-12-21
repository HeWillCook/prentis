import { useId, useState } from 'react'
import {
  answerBlindReview,
  applyWrapper,
  blindReviewItems,
  compareBlindReview,
  sittingMissReview,
  tagMiss,
  wrapperPlan,
  wrapperQuestions,
  type BlindComparison,
  type WrapperPlan,
  type WrapperQuestion,
} from '../app'
import {
  missCauses,
  type MissCause,
  type SittingRun,
  type Subject,
  type WrapperAnswers,
} from '../contracts'
import { localClock } from './clock'
import { ExamMarking } from './ExamMarking'
import { MathText } from './MathText'

// After a sitting has been submitted, this panel runs the three local review stages:
// blind review of flagged items, miss tags, and the wrapper. It never messages a teacher and
// only writes through the sitting APIs, so the exam answers, results and evidence stay intact.
// It renders as inline content for an existing Modal or an embedded lab; it adds no dialog.

const missCauseLabels: Record<MissCause, string> = {
  misread: 'Misread the question',
  'method-choice': 'Picked the wrong method',
  slip: 'A slip',
  timing: 'Timing',
  'content-gap': 'A content gap',
}

const cardStyle = {
  display: 'grid',
  gap: 8,
  padding: '10px 12px',
  border: '1px solid var(--line)',
  borderRadius: 9,
  background: 'var(--nav)',
} as const

const mutedStyle = { margin: 0, color: 'var(--muted)', fontSize: '0.85rem' } as const

const optionLabelStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  margin: 0,
  fontSize: '0.9rem',
  cursor: 'pointer',
} as const

const choiceGroupStyle = { border: 0, padding: 0, margin: 0, minWidth: 0 } as const

export type SittingReviewProps = {
  data: Subject
  edit: (data: Subject) => void
  close: () => void
}

type SubmittedProps = SittingReviewProps & { sitting: SittingRun }

function SubmittedReview({ data, edit, close, sitting }: SubmittedProps) {
  const idPrefix = useId()
  const headingId = `${idPrefix}-heading`
  const blindId = `${idPrefix}-blind`
  const missesId = `${idPrefix}-misses`
  const wrapperId = `${idPrefix}-wrapper`

  const blindItems = blindReviewItems(data)
  const blindSkipped = blindItems.skipped
  const missReview = sittingMissReview(data)
  const misses = missReview?.misses ?? []
  const missSkipped = missReview?.skipped ?? []
  const explained = new Set([...blindSkipped, ...missSkipped].map((entry) => entry.itemId))
  const changedSkipped = sitting.itemIds.flatMap((itemId, index) => {
    const result = sitting.results?.[itemId]
    if (!result?.changed || explained.has(itemId)) return []
    return [{ itemId, question: index + 1, reason: 'It changed during the sitting and was not judged.' }]
  })
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      blindItems.map((item) => [item.id, sitting.blind?.[item.id]?.input ?? '']),
    ),
  )
  const [comparisons, setComparisons] = useState<Record<string, BlindComparison>>({})
  const [blindError, setBlindError] = useState<string>()
  const [missError, setMissError] = useState<string>()
  const [wrapperDraft, setWrapperDraft] = useState<Partial<WrapperAnswers>>(() => ({
    ...(sitting.wrapper ?? {}),
  }))
  const [plan, setPlan] = useState<WrapperPlan | undefined>(() =>
    sitting.wrapper ? wrapperPlan(sitting.wrapper, localClock().day) : undefined,
  )
  const [wrapperError, setWrapperError] = useState<string>()
  const [status, setStatus] = useState('')

  const questionNumber = (itemId: string) => {
    const at = sitting.itemIds.indexOf(itemId)
    return at >= 0 ? at + 1 : undefined
  }

  function saveBlindAnswer(itemId: string) {
    const result = answerBlindReview(data, itemId, drafts[itemId] ?? '', localClock())
    if (result.reason) {
      setBlindError(result.reason)
      return
    }
    setBlindError(undefined)
    setComparisons((current) => {
      const next = { ...current }
      delete next[itemId]
      return next
    })
    edit(result.data)
    setStatus('Blind answer saved. The key stays hidden until you compare.')
  }

  function compare(itemId: string) {
    const compared = compareBlindReview(data)
    const found = compared.find((entry) => entry.itemId === itemId)
    if (!found) {
      const skipped = compared.skipped.find((entry) => entry.itemId === itemId)
      setBlindError(
        skipped
          ? `Question ${skipped.question} skipped: ${skipped.reason}`
          : 'Save a blind answer before comparing.',
      )
      return
    }
    setBlindError(undefined)
    setComparisons((current) => ({ ...current, [itemId]: found }))
    setStatus('Comparison shown.')
  }

  function hideComparison(itemId: string) {
    setComparisons((current) => {
      const next = { ...current }
      delete next[itemId]
      return next
    })
  }

  function chooseCause(itemId: string, cause: MissCause) {
    const result = tagMiss(data, itemId, cause, localClock())
    if (result.reason) {
      setMissError(result.reason)
      return
    }
    setMissError(undefined)
    edit(result.data)
    setStatus(`Miss tagged: ${missCauseLabels[cause]}.`)
  }

  function chooseWrapper(id: WrapperQuestion['id'], value: string) {
    setWrapperDraft((current) => ({ ...current, [id]: value }) as Partial<WrapperAnswers>)
    setPlan(undefined)
    setWrapperError(undefined)
  }

  function saveWrapper() {
    const result = applyWrapper(data, wrapperDraft as WrapperAnswers, localClock())
    if (result.reason) {
      setWrapperError(result.reason)
      return
    }
    setWrapperError(undefined)
    setPlan(result.plan)
    edit(result.data)
    setStatus('Wrapper saved. The plan is adjusted; exam evidence is unchanged.')
  }

  return (
    <section
      aria-labelledby={headingId}
      style={{
        display: 'grid',
        gap: 16,
        width: '100%',
        maxWidth: 720,
        margin: '0 auto',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      <header style={{ display: 'grid', gap: 4 }}>
        <h2 id={headingId}>Sitting review</h2>
        <p style={mutedStyle}>
          Blind review, miss tags and the wrapper stay local. Your exam answers and evidence
          are not rewritten.
        </p>
      </header>
      {status && (
        <p role="status" aria-live="polite" style={{ margin: 0, color: 'var(--muted)' }}>
          {status}
        </p>
      )}
      {changedSkipped.length > 0 && (
        <div aria-label="Skipped questions" style={{ display: 'grid', gap: 4 }}>
          {changedSkipped.map((entry) => (
            <p key={entry.itemId} style={mutedStyle}>
              Skipped question {entry.question}: {entry.reason}
            </p>
          ))}
        </div>
      )}

      <ExamMarking data={data} edit={edit} sitting={sitting} />

      <section aria-labelledby={blindId} style={{ display: 'grid', gap: 10 }}>
        <h3 id={blindId}>Blind review</h3>
        <p style={mutedStyle}>
          Re-answer the questions you flagged. The key stays hidden until you choose to compare.
        </p>
        {blindItems.length === 0 ? (
          <p style={mutedStyle}>No flagged items to re-answer.</p>
        ) : (
          <ol style={{ display: 'grid', gap: 10, margin: 0, padding: 0, listStyle: 'none' }}>
            {blindItems.map((item, index) => {
              const number = questionNumber(item.id) ?? index + 1
              const draft = drafts[item.id] ?? ''
              const hasBlindAnswer = sitting.blind?.[item.id] !== undefined
              const comparison = comparisons[item.id]
              return (
                <li key={item.id} style={cardStyle}>
                  <p style={{ margin: 0, fontWeight: 600 }}>Question {number}</p>
                  <p style={{ margin: 0 }}>
                    <MathText>{item.stem}</MathText>
                  </p>
                  <label style={{ display: 'grid', gap: 4, margin: 0 }}>
                    <span style={mutedStyle}>Blind answer</span>
                    <textarea
                      aria-label={`Blind answer for question ${number}`}
                      rows={2}
                      maxLength={8000}
                      value={draft}
                      onChange={(event) =>
                        setDrafts((current) => ({ ...current, [item.id]: event.target.value }))
                      }
                    />
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="primary"
                      disabled={!draft.trim()}
                      onClick={() => saveBlindAnswer(item.id)}
                    >
                      Save blind answer
                    </button>
                    {hasBlindAnswer && !comparison && (
                      <button
                        type="button"
                        className="outline"
                        onClick={() => compare(item.id)}
                      >
                        Compare with the key
                      </button>
                    )}
                    {hasBlindAnswer && <span style={mutedStyle}>Saved · key hidden until you compare</span>}
                  </div>
                  {comparison && (
                    <div
                      aria-label={`Comparison for question ${number}`}
                      style={{ ...cardStyle, background: 'var(--canvas)' }}
                    >
                      <dl
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'max-content minmax(0, 1fr)',
                          gap: '4px 10px',
                          margin: 0,
                        }}
                      >
                        <dt>
                          <strong>Key</strong>
                        </dt>
                        <dd style={{ margin: 0 }}>
                          <MathText>{comparison.key}</MathText>
                        </dd>
                        <dt>
                          <strong>Exam answer</strong>
                        </dt>
                        <dd style={{ margin: 0 }}>
                          <MathText>{comparison.first || '(blank)'}</MathText>
                        </dd>
                        <dt>
                          <strong>Blind answer</strong>
                        </dt>
                        <dd style={{ margin: 0 }}>
                          <MathText>{comparison.second || '(blank)'}</MathText>
                        </dd>
                      </dl>
                      <p style={{ margin: 0 }}>
                        <strong>
                          {comparison.improved
                            ? 'You improved'
                            : comparison.changed
                              ? 'Your answer changed'
                              : 'Same answer'}
                        </strong>
                      </p>
                      <div>
                        <button
                          type="button"
                          className="outline"
                          onClick={() => hideComparison(item.id)}
                        >
                          Hide comparison
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        )}
        {blindSkipped.length > 0 && (
          <div aria-label="Skipped blind review questions" style={{ display: 'grid', gap: 4 }}>
            {blindSkipped.map((entry) => (
              <p key={entry.itemId} style={mutedStyle}>
                Skipped question {entry.question}: {entry.reason}
              </p>
            ))}
          </div>
        )}
        {blindError && <p role="alert">{blindError}</p>}
      </section>

      <section aria-labelledby={missesId} style={{ display: 'grid', gap: 10 }}>
        <h3 id={missesId}>Tag misses</h3>
        <p style={mutedStyle}>
          Every judged miss gets a cause. Tagging is local and changes no sitting result.
        </p>
        {misses.length === 0 ? (
          <p style={mutedStyle}>No judged misses to tag.</p>
        ) : (
          <ol style={{ display: 'grid', gap: 10, margin: 0, padding: 0, listStyle: 'none' }}>
            {misses.map((miss, index) => {
              const number = questionNumber(miss.itemId) ?? index + 1
              const taggedCause = sitting.misses?.find(
                (entry) => entry.itemId === miss.itemId,
              )?.cause
              return (
                <li key={miss.itemId} style={cardStyle}>
                  <p style={{ margin: 0, fontWeight: 600 }}>Question {number}</p>
                  <p style={{ margin: 0 }}>
                    <MathText>{miss.stem}</MathText>
                  </p>
                  <p style={mutedStyle}>
                    Your answer: <MathText>{miss.input || '(blank)'}</MathText>
                  </p>
                  <fieldset style={choiceGroupStyle}>
                    <legend style={{ padding: 0, fontWeight: 600 }}>Why did you miss it?</legend>
                    <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                      {missCauses.map((cause) => (
                        <label key={cause} style={optionLabelStyle}>
                          <input
                            type="radio"
                            name={`${idPrefix}-miss-${miss.itemId}`}
                            value={cause}
                            checked={taggedCause === cause}
                            onChange={() => chooseCause(miss.itemId, cause)}
                          />
                          <span>{missCauseLabels[cause]}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </li>
              )
            })}
          </ol>
        )}
        {missSkipped.length > 0 && (
          <div aria-label="Skipped miss questions" style={{ display: 'grid', gap: 4 }}>
            {missSkipped.map((entry) => (
              <p key={entry.itemId} style={mutedStyle}>
                Skipped question {entry.question}: {entry.reason}
              </p>
            ))}
          </div>
        )}
        {missError && <p role="alert">{missError}</p>}
      </section>

      <section aria-labelledby={wrapperId} style={{ display: 'grid', gap: 12 }}>
        <h3 id={wrapperId}>Wrapper</h3>
        <p style={mutedStyle}>
          Three questions about how the sitting felt. Answers adjust the next review plan and
          never touch exam evidence.
        </p>
        {wrapperQuestions.map((question) => (
          <fieldset key={question.id} style={choiceGroupStyle}>
            <legend style={{ padding: 0, fontWeight: 600 }}>{question.prompt}</legend>
            <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
              {question.options.map((option) => (
                <label key={option.value} style={optionLabelStyle}>
                  <input
                    type="radio"
                    name={`${idPrefix}-wrapper-${question.id}`}
                    value={option.value}
                    checked={wrapperDraft[question.id] === option.value}
                    onChange={() => chooseWrapper(question.id, option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {wrapperError && <p role="alert">{wrapperError}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <button type="button" className="primary" onClick={saveWrapper}>
            Save wrapper
          </button>
        </div>
        {plan && (
          <div style={cardStyle} aria-label="Wrapper plan">
            <p style={{ margin: 0 }}>
              <strong>Next review:</strong> <span>{plan.nextReview}</span>
            </p>
            {plan.focus && (
              <p style={{ margin: 0 }}>
                <strong>Focus:</strong> {missCauseLabels[plan.focus]}
              </p>
            )}
            <p style={{ margin: 0 }}>
              {plan.timedPractice ? 'Timed practice is suggested.' : 'Untimed practice is suggested.'}
            </p>
          </div>
        )}
      </section>

      <div className="study-line" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="primary" onClick={close}>
          Close
        </button>
      </div>
    </section>
  )
}

export function SittingReview({ data, edit, close }: SittingReviewProps) {
  const sitting = data.sitting
  if (!sitting || sitting.status !== 'submitted') return null
  return (
    <SubmittedReview
      key={sitting.id}
      data={data}
      edit={edit}
      close={close}
      sitting={sitting}
    />
  )
}
