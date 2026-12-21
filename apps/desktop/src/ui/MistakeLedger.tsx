import type { Ref } from 'react'
import type { slipLedgerOf } from '../app'

// The ledger the app derives from evidence. Named from the app function so this module
// reads it without depending on the learning layer.
type SlipLedger = ReturnType<typeof slipLedgerOf>

function weekday(day: string) {
  return new Date(day + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })
}

// The mistake ledger: one row per slip class and topic, with the attempts behind it.
// It is derived on demand, so a closed ledger costs nothing. It lives in its own module
// so the ledger, opened on purpose, is fetched only when a learner asks for it.
export function MistakeLedger({
  ledger,
  steps,
  hide,
  ref,
}: {
  ledger: SlipLedger
  steps: readonly { id: string; topic: string }[]
  hide?: () => void
  ref?: Ref<HTMLElement>
}) {
  return (
    <section className="overview-notes" aria-label="Mistake ledger" ref={ref}>
      <h2>
        Mistakes{' '}
        {hide && (
          <button className="suggestion" onClick={hide}>
            Hide
          </button>
        )}
      </h2>
      {ledger.groups.length ? (
        <ul>
          {ledger.groups.map((group) => (
            <li key={group.slip + '|' + (group.topicId ?? '')}>
              <details>
                <summary>
                  {group.label} · {steps.find((step) => step.id === group.topicId)?.topic ?? 'Step'} ·{' '}
                  {group.attempts.length}
                </summary>
                <small className="overview-attempts">
                  {group.attempts.map((attempt) => (
                    <span key={attempt.id}>
                      <span data-time>{weekday(attempt.day)} · </span>step {attempt.step + 1}
                    </span>
                  ))}
                </small>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p>No named mistakes yet.</p>
      )}
    </section>
  )
}
