import { useState } from 'react'
import { allExamItems, examQuestionFor, fixExamKey, keepExamKey, markSittingExamQuestion } from '../app'
import type { SittingRun, Subject } from '../contracts'
import { localClock } from './clock'
import { MathText } from './MathText'

// After a sitting, practice-exam answers wait to be marked (ADR 0017). Each shows the learner's
// answer beside the suggested key; they keep or fix the key, then the checker marks a number or
// expression and the learner marks written working. The result changes the sitting's score
// only: nothing here writes evidence.

const muted = { margin: 0, color: 'var(--muted)', fontSize: '0.85rem' } as const
const card = { display: 'grid', gap: 8, padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 9, background: 'var(--nav)' } as const

export function ExamMarking({ data, edit, sitting }: { data: Subject; edit: (next: Subject) => void; sitting: SittingRun }) {
  const [fixing, setFixing] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState('')
  const exam = new Map(allExamItems(data).map((item) => [item.id, item]))
  const waiting = sitting.itemIds.filter((id) => {
    const result = sitting.results?.[id]
    return exam.has(id) && result?.answered && !result.judged && !result.changed
  })
  if (!waiting.length) return null

  function apply(result: { data: Subject; reason?: string }, then?: (next: Subject) => { data: Subject; reason?: string }) {
    if (result.reason) {
      setProblem(result.reason)
      return
    }
    let next = result.data
    if (then) {
      const marked = then(next)
      if (marked.reason && !/mark it yourself/i.test(marked.reason)) {
        setProblem(marked.reason)
      } else if (!marked.reason) next = marked.data
    }
    setProblem('')
    edit(next)
  }

  return (
    <section aria-label="Mark your exam answers" style={{ display: 'grid', gap: 10 }}>
      <h3>Mark your exam answers</h3>
      <p style={muted}>
        Check each suggested key against your answer. Keep it or fix it, and the answer is marked. This changes the
        sitting’s score only.
      </p>
      <ol style={{ display: 'grid', gap: 10, margin: 0, padding: 0, listStyle: 'none' }}>
        {waiting.map((id) => {
          const item = exam.get(id)!
          const question = examQuestionFor(data, item)
          if (!question) return null
          const number = sitting.itemIds.indexOf(id) + 1
          const draft = fixing[id]
          const answer = sitting.results?.[id]?.input ?? ''
          return (
            <li key={id} style={card} aria-label={`Exam question ${number}`}>
              <p style={{ margin: 0, fontWeight: 600 }}>Question {number}</p>
              <p style={{ margin: 0 }}>
                <MathText>{question.stem}</MathText>
              </p>
              <p style={muted}>Your answer: {answer}</p>
              <div>
                <p style={muted}>{question.status === 'kept' ? 'Key' : 'Suggested key'}</p>
                <MathText>{question.key}</MathText>
              </div>
              {draft !== undefined ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <input
                    aria-label={`Correct key for question ${number}`}
                    value={draft}
                    maxLength={2000}
                    onChange={(event) => setFixing((current) => ({ ...current, [id]: event.target.value }))}
                  />
                  <button
                    type="button"
                    className="primary"
                    disabled={!draft.trim()}
                    onClick={() => {
                      apply(fixExamKey(data, question.id, draft, localClock()), (next) => markSittingExamQuestion(next, id))
                      setFixing(({ [id]: _drop, ...rest }) => rest)
                    }}
                  >
                    Save the key
                  </button>
                </div>
              ) : question.status === 'suggested' ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => apply(keepExamKey(data, question.id, localClock()), (next) => markSittingExamQuestion(next, id))}
                  >
                    The key is right
                  </button>
                  <button type="button" onClick={() => setFixing((current) => ({ ...current, [id]: question.key }))}>
                    Fix the key
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {question.answer === 'written' || !markSittingExamQuestion(data, id).data.sitting?.results?.[id]?.judged ? (
                    <>
                      <span style={muted}>Compare with the key and mark it yourself.</span>
                      <button type="button" className="primary" onClick={() => apply(markSittingExamQuestion(data, id, true))}>
                        I had it
                      </button>
                      <button type="button" onClick={() => apply(markSittingExamQuestion(data, id, false))}>
                        I didn’t
                      </button>
                    </>
                  ) : (
                    <button type="button" className="primary" onClick={() => apply(markSittingExamQuestion(data, id))}>
                      Mark it
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {problem && (
        <p role="alert" style={{ margin: 0 }}>
          {problem}
        </p>
      )}
    </section>
  )
}
