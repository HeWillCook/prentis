import { useEffect, useRef, useState } from 'react'
import { MathText } from './MathText'

export type SuggestionOfferRow = { id: string; title: string }
type Row = SuggestionOfferRow & { state: 'suggested' | 'kept' | 'dismissed' }

const inlineUndoMs = 10_000

/**
 * The teacher's bank suggestions, offered where the reply is. Each suggestion can be kept
 * (with an inline Undo, as in the Bank panel) or left for later as a suggestion; nothing
 * here opens a modal or steals focus when it appears.
 */
export function BankSuggestionOffer({
  rows: offered,
  keep: onKeep,
  undo: onUndo,
  say: onSay,
  reveal: onReveal,
}: {
  rows: readonly SuggestionOfferRow[]
  keep: (entryId: string) => string | undefined
  undo?: (entryId: string) => string | undefined
  say: (text: string) => void
  reveal: (entryId: string) => void
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    offered.slice(0, 3).map((row) => ({ id: row.id, title: row.title, state: 'suggested' })),
  )
  const more = offered.slice(3)
  const [keptNonce, setKeptNonce] = useState(0)
  const undoButtons = useRef(new Map<string, HTMLButtonElement>())

  useEffect(() => {
    if (!keptNonce) return
    const kept = rows.find((row) => row.state === 'kept')
    if (!kept) return
    undoButtons.current.get(kept.id)?.focus()
    const timer = window.setTimeout(() => {
      setRows((current) => current.filter((row) => !(row.id === kept.id && row.state === 'kept')))
    }, inlineUndoMs)
    return () => window.clearTimeout(timer)
  }, [keptNonce])

  const visible = rows.filter((row) => row.state !== 'dismissed')
  if (!visible.length) return null

  const keep = (entryId: string) => {
    const refusal = onKeep(entryId)
    if (refusal) {
      onSay(refusal)
      return
    }
    setRows((current) =>
      current.map((row) => (row.id === entryId ? { ...row, state: 'kept' as const } : row)),
    )
    setKeptNonce((current) => current + 1)
  }
  const undo = (entryId: string) => {
    const refusal = onUndo ? onUndo(entryId) : 'There is nothing to undo for that entry.'
    if (refusal) {
      onSay(refusal)
      return
    }
    setRows((current) =>
      current.map((row) =>
        row.id === entryId && row.state === 'kept' ? { ...row, state: 'suggested' as const } : row,
      ),
    )
    setKeptNonce(0)
  }
  const notNow = (entryId: string) => {
    setRows((current) =>
      current.map((row) => (row.id === entryId ? { ...row, state: 'dismissed' as const } : row)),
    )
  }

  return (
    <div className="bank-suggestion-offer" role="group" aria-label="Teacher suggestions">
      <p className="bank-suggestion-offer-head">{'The teacher suggests keeping: '}</p>
      <ul>
        {visible.map((row) =>
          row.state === 'kept' ? (
            <li key={row.id}>
              <span>
                Kept <MathText bareMath>{row.title}</MathText>
              </span>
              {' · '}
              <button
                type="button"
                ref={(node) => {
                  if (node) undoButtons.current.set(row.id, node)
                  else undoButtons.current.delete(row.id)
                }}
                className="bank-undo-btn"
                onClick={() => undo(row.id)}
              >
                Undo
              </button>
            </li>
          ) : (
            <li key={row.id}>
              <button
                type="button"
                className="bank-suggestion-title"
                onClick={() => onReveal(row.id)}
              >
                <MathText bareMath>{row.title}</MathText>
              </button>
              {' · '}
              <button type="button" onClick={() => keep(row.id)}>
                Keep
              </button>
              {' · '}
              <button type="button" onClick={() => notNow(row.id)}>
                Not now
              </button>
            </li>
          ),
        )}
      </ul>
      {!!more.length && (
        <button
          type="button"
          className="bank-suggestion-more"
          onClick={() => onReveal(more[0]!.id)}
        >
          +{more.length} more in the Bank
        </button>
      )}
    </div>
  )
}
