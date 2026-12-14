import { useEffect, useRef } from 'react'
import { ArrowDown, Check, X } from 'lucide-react'
import type { BeatBlock } from '../contracts'
import { MathText } from './MathText'
import { seededShuffle } from './shuffle'

type Explain = Extract<BeatBlock, { kind: 'explain' }>

/**
 * A guided explanation that unfolds one idea at a time. Earlier ideas stay in view above, so it
 * reads as one continuous explanation. A step may pose a quick tap question; any answer moves
 * on (with the reason shown), because a tap checks understanding and is never an attempt.
 */
export function ExplainBlock({
  block,
  reached,
  taps,
  pointed,
  onReach,
  onTap,
  onFocusStep,
  ask,
}: {
  block: Explain
  // Index of the furthest step shown.
  reached: number
  // The choice tapped at each step, by step index.
  taps: Record<number, string>
  pointed: boolean
  onReach: (step: number) => void
  onTap: (step: number, choice: string) => void
  // Apply a step's slider position and spotlight when it becomes current.
  onFocusStep: (step: Explain['steps'][number]) => void
  ask: (text: string) => void
}) {
  const last = Math.min(reached, block.steps.length - 1)
  const current = block.steps[last]!
  const waiting = !!current.ask && taps[last] === undefined
  const done = last === block.steps.length - 1 && !waiting
  const newest = useRef<HTMLDivElement>(null)
  const firstRender = useRef(true)

  useEffect(() => {
    onFocusStep(current)
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    newest.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    newest.current?.focus({ preventScroll: true })
    // Only a newly revealed step moves the view; re-renders keep the learner's place.
  }, [last])

  return (
    <div className={'beat-block beat-explain' + (pointed ? ' teacher-point' : '')} tabIndex={pointed ? -1 : undefined}>
      <div className="beat-block-head">
        <span className="beat-block-tag">
          <MathText>{block.title ?? 'Explanation'}</MathText>
        </span>
        <span className="beat-explain-count" aria-hidden="true">
          {last + 1} / {block.steps.length}
        </span>
      </div>
      <ol className="beat-explain-steps">
        {block.steps.slice(0, last + 1).map((step, i) => {
          const tapped = taps[i]
          return (
            <li key={i} className={i === last ? 'current' : 'earlier'}>
              <div ref={i === last ? newest : undefined} tabIndex={-1} className="beat-explain-say">
                <MathText>{step.say}</MathText>
              </div>
              {step.ask && (
                <div className="beat-explain-ask" role="group" aria-label="Quick check">
                  <p>
                    <MathText>{step.ask.prompt}</MathText>
                  </p>
                  <div className="beat-explain-choices">
                    {seededShuffle(step.ask.choices, i + step.ask.prompt).map((choice) => {
                      const picked = tapped === choice
                      const right = choice === step.ask!.answer
                      return (
                        <button
                          key={choice}
                          type="button"
                          className={
                            'beat-explain-choice' +
                            (tapped !== undefined && right ? ' right' : '') +
                            (picked && !right ? ' wrong' : '')
                          }
                          aria-pressed={picked}
                          disabled={tapped !== undefined}
                          onClick={() => onTap(i, choice)}
                        >
                          {tapped !== undefined && right && <Check aria-hidden="true" />}
                          {picked && !right && <X aria-hidden="true" />}
                          <MathText>{choice}</MathText>
                        </button>
                      )
                    })}
                  </div>
                  {tapped !== undefined && (
                    <p className="beat-explain-why" role="status">
                      <strong>{tapped === step.ask.answer ? 'Yes. ' : 'Not quite. '}</strong>
                      <MathText>{step.ask.why}</MathText>
                    </p>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <div className="beat-explain-actions">
        {!done ? (
          <button type="button" className="beat-explain-next" disabled={waiting} onClick={() => onReach(last + 1)}>
            <ArrowDown aria-hidden="true" /> {waiting ? 'Answer to continue' : 'Continue'}
          </button>
        ) : (
          <span className="beat-explain-done">
            <Check aria-hidden="true" /> That’s the idea
          </span>
        )}
      </div>
    </div>
  )
}
