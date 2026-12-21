import { useState, type ReactNode } from 'react'
import { MathText } from './MathText'

/**
 * A faded worked-example ladder inside an already-open walkthrough.
 *
 * All steps start visible. Each fade hides the next step from the end, until only the setup
 * remains. Hidden steps stay writable so the learner can attempt them and compare with the
 * worked step. This is private practice: it records no evidence and asks no teacher.
 */
export function FadedExample({ steps, children }: {
  steps: readonly { how: string; why: string }[]
  children?: ReactNode
}) {
  const [practising, practise] = useState(false)
  const total = steps.length
  const maxHidden = Math.max(0, total - 1)
  const [hiddenRequested, setHiddenRequested] = useState(0)
  const [attempts, setAttempts] = useState<Record<number, string>>({})
  const [compared, setCompared] = useState<Record<number, boolean>>({})
  const hiddenCount = Math.min(hiddenRequested, maxHidden)
  const firstHidden = total - hiddenCount
  const canHideMore = hiddenCount < maxHidden
  const changed =
    hiddenCount > 0 ||
    Object.values(attempts).some((value) => value.length > 0) ||
    Object.values(compared).some(Boolean)

  const reset = () => {
    setHiddenRequested(0)
    setAttempts({})
    setCompared({})
  }

  // The original walkthrough may already be on a step the learner wants to hide.
  // Swap the two views so that step cannot give away the answer during practice.
  if (children && !practising) {
    return <>
      {children}
      {total > 1 && (
        <button type="button" className="outline" onClick={() => practise(true)}>
          Practise with fewer steps
        </button>
      )}
    </>
  }
  return (
    <section
      aria-label="Faded worked example"
      style={{
        border: '1px solid var(--line, #c8c4b8)',
        borderRadius: 6,
        padding: '10px 12px',
        background: 'var(--canvas, transparent)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      {children && <button type="button" onClick={() => practise(false)}>Back to walkthrough</button>}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <strong>Faded worked example</strong>
        <small aria-live="polite" style={{ color: 'var(--muted, inherit)' }}>
          {hiddenCount === 0 ? 'All steps shown' : `${hiddenCount} of ${total} ${hiddenCount === 1 ? 'step' : 'steps'} hidden`}
        </small>
      </div>
      <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--muted, inherit)' }}>
        Hide the last steps one at a time, write your own attempt, then compare it with the worked step.
        Nothing here is checked or recorded.
      </p>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {steps.map((step, index) => {
          const isHidden = index >= firstHidden
          const isCompared = !!compared[index]
          const label = `Step ${index + 1}`
          return (
            <li
              key={index}
              style={{
                border: '1px solid var(--line, #c8c4b8)',
                borderRadius: 6,
                padding: '8px 10px',
                background: 'var(--nav, transparent)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <strong style={{ fontSize: '0.84rem' }}>
                {label} · {isHidden ? (isCompared ? 'Compared' : 'Hidden') : 'Worked'}
              </strong>
              {!isHidden && (
                <>
                  <p style={{ margin: 0, fontWeight: 500 }}>
                    <MathText>{step.how}</MathText>
                  </p>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--muted, inherit)' }}>
                    <MathText>{step.why}</MathText>
                  </p>
                </>
              )}
              {isHidden && (
                <>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.86rem' }}>
                    <span>Your attempt for step {index + 1}</span>
                    <textarea
                      aria-label={`Your attempt for step ${index + 1}`}
                      rows={2}
                      maxLength={2000}
                      placeholder="Write your step here, then compare."
                      value={attempts[index] ?? ''}
                      onChange={(event) =>
                        setAttempts((prev) => ({ ...prev, [index]: event.target.value }))
                      }
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '6px 8px',
                        border: '1px solid var(--line, #c8c4b8)',
                        borderRadius: 5,
                        background: 'var(--canvas, transparent)',
                        color: 'inherit',
                        font: 'inherit',
                      }}
                    />
                  </label>
                  {!isCompared ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => setCompared((prev) => ({ ...prev, [index]: true }))}
                      >
                        Compare step {index + 1}
                      </button>
                    </div>
                  ) : (
                    <>
                      <p role="status" style={{ margin: 0, fontSize: '0.86rem' }}>
                        Step {index + 1} revealed for comparison.
                      </p>
                      <div
                        style={{
                          borderLeft: '2px solid var(--violet, var(--accent, #7a5ea8))',
                          paddingLeft: 8,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <p style={{ margin: 0, fontWeight: 500 }}>
                          <MathText>{step.how}</MathText>
                        </p>
                        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--muted, inherit)' }}>
                          <MathText>{step.why}</MathText>
                        </p>
                      </div>
                    </>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ol>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        {canHideMore && (
          <button
            type="button"
            onClick={() => setHiddenRequested((count) => Math.min(maxHidden, count + 1))}
          >
            {hiddenCount === 0 ? 'Hide last step' : 'Hide another step'}
          </button>
        )}
        <button type="button" onClick={reset} disabled={!changed}>
          Reset
        </button>
      </div>
    </section>
  )
}
