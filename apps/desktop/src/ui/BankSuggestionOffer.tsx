import { useEffect, useRef, useState } from 'react'
import type { BankEntry } from '../contracts'
import { MathText } from './MathText'

export type SuggestionRow = { id: string; title: string }
type Row = SuggestionRow & {
  /** Derived from the bank itself, so a row kept or removed elsewhere says so here. */
  state: 'suggested' | 'kept' | 'removed'
  /** This offer's own keep, while that keep is still the latest change to its entry. */
  token?: string
  /** When this row's inline Undo stops being offered. */
  expiresAt?: number
}

const inlineUndoMs = 10_000

function focusable(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ]
}

function after(node: HTMLElement | null): HTMLElement | undefined {
  if (!node) return undefined
  return focusable().find(
    (candidate) => !!(node.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING),
  )
}

function nextRowControl(node: Element | null | undefined): HTMLElement | undefined {
  for (let next = node?.nextElementSibling; next; next = next.nextElementSibling) {
    const control = next.querySelector<HTMLElement>('button')
    if (control) return control
  }
  return undefined
}

/**
 * The teacher's bank suggestions, offered where the reply is. Each suggestion can be kept
 * (with its own inline Undo, as in the Bank panel) or left for later as a suggestion.
 * Whether a row is still suggested comes from the live bank, so keeping or removing it
 * anywhere else shows here at once. Nothing opens a modal or steals focus on arrival.
 */
export function BankSuggestionOffer({
  rows: offered,
  bank,
  dismissed,
  undoInfo,
  keep: onKeep,
  undo: onUndo,
  dismiss: onDismiss,
  say: onSay,
  reveal: onReveal,
  revealMore: onRevealMore,
}: {
  rows: readonly SuggestionRow[]
  /** The live bank: each row's state is read from it, never kept in this component. */
  bank: readonly BankEntry[]
  dismissed: ReadonlySet<string>
  /** This offer's latest change to an entry, when it is a keep that still owns its Undo. */
  undoInfo: (entryId: string) => { token: string; kind: string; at: number } | undefined
  keep: (entryId: string) => string | undefined
  undo?: (token: string) => string | undefined
  dismiss: (entryId: string) => void
  say: (text: string) => void
  reveal: (entryId: string) => void
  revealMore: () => void
}) {
  const rows: Row[] = offered
    .filter((row) => !dismissed.has(row.id))
    .map((row) => {
      const entry = bank.find((item) => item.id === row.id)
      if (!entry) return { ...row, state: 'removed' as const }
      if (entry.status !== 'confirmed') return { ...row, state: 'suggested' as const }
      const operation = undoInfo(row.id)
      return {
        ...row,
        state: 'kept' as const,
        ...(operation?.kind === 'keep'
          ? { token: operation.token, expiresAt: operation.at + inlineUndoMs }
          : {}),
      }
    })
  const root = useRef<HTMLDivElement>(null)
  const undoButtons = useRef(new Map<string, HTMLButtonElement>())
  const keepFocus = useRef<string | undefined>(undefined)
  // A cleared row hands focus back to its own control, then the next row, then the reply.
  const pendingFocus = useRef<{ id: string; element?: HTMLElement } | undefined>(undefined)
  const [expired, setExpired] = useState<ReadonlySet<string>>(
    () => new Set(rows.filter((row) => row.expiresAt !== undefined && row.expiresAt <= Date.now()).map((row) => row.token!)),
  )
  const visible = rows
  const shown = visible.slice(0, 3)
  const more = visible.slice(3)

  // One timer per kept row, from that row's own keep. Two keeps in ten seconds each keep
  // their own Undo and each expires on its own clock.
  const timers = rows
    .filter((row) => row.token && row.expiresAt !== undefined)
    .map((row) => row.token + ':' + row.expiresAt)
    .join('|')
  useEffect(() => {
    const running = rows
      .filter((row) => row.token && row.expiresAt !== undefined && row.expiresAt > Date.now())
      .map((row) =>
        window.setTimeout(() => {
          const rowNode = root.current?.querySelector<HTMLElement>('[data-offer-id="' + row.id + '"]')
          if (rowNode?.contains(document.activeElement)) pendingFocus.current = { id: row.id }
          setExpired((current) => new Set(current).add(row.token!))
        }, row.expiresAt! - Date.now()),
      )
    return () => running.forEach((timer) => window.clearTimeout(timer))
    // The timer list is the tokens and their expiry times, in order.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timers])
  useEffect(() => {
    const id = keepFocus.current
    if (!id) return
    const button = undoButtons.current.get(id)
    if (!button) return
    keepFocus.current = undefined
    button.focus()
    // Runs after the parent has turned this row into a kept one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])
  useEffect(() => {
    const pending = pendingFocus.current
    if (!pending) return
    pendingFocus.current = undefined
    const row = root.current?.querySelector<HTMLElement>('[data-offer-id="' + pending.id + '"]')
    let target = row?.querySelector<HTMLElement>('button')
    if (!target) target = nextRowControl(row)
    target ??= pending.element
    target ??= after(root.current)
    target?.focus()
  })

  if (!visible.length) return null

  const keep = (entryId: string) => {
    const refusal = onKeep(entryId)
    if (refusal) {
      onSay(refusal)
      return
    }
    keepFocus.current = entryId
  }
  const undo = (row: Row) => {
    if (!row.token) return
    const node = root.current?.querySelector<HTMLElement>('[data-offer-id="' + row.id + '"]')
    if (node?.contains(document.activeElement)) {
      pendingFocus.current = { id: row.id, element: nextRowControl(node) ?? after(root.current) }
    }
    const refusal = onUndo ? onUndo(row.token) : 'There is nothing to undo for that entry.'
    if (refusal) onSay(refusal)
  }
  const notNow = (entryId: string) => {
    const node = root.current?.querySelector<HTMLElement>('[data-offer-id="' + entryId + '"]')
    if (node?.contains(document.activeElement)) {
      pendingFocus.current = { id: entryId, element: nextRowControl(node) ?? after(root.current) }
    }
    onDismiss(entryId)
  }

  return (
    <div ref={root} className="bank-suggestion-offer" role="group" aria-label="Teacher suggestions">
      <p className="bank-suggestion-offer-head">{'The teacher suggests keeping: '}</p>
      <ul>
        {shown.map((row) => {
          const rowNode = (
            <span className="bank-suggestion-title" data-offer-title="">
              <MathText bareMath>{row.title}</MathText>
            </span>
          )
          if (row.state === 'kept') {
            const canUndo =
              !!onUndo &&
              !!row.token &&
              !expired.has(row.token) &&
              (row.expiresAt === undefined || row.expiresAt > Date.now())
            return (
              <li key={row.id} data-offer-id={row.id}>
                <span className="bank-suggestion-state">Kept </span>
                <button type="button" className="bank-suggestion-title" onClick={() => onReveal(row.id)}>
                  {rowNode}
                </button>
                {canUndo && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      ref={(node) => {
                        if (node) undoButtons.current.set(row.id, node)
                        else undoButtons.current.delete(row.id)
                      }}
                      className="bank-undo-btn"
                      onClick={() => undo(row)}
                    >
                      Undo
                    </button>
                  </>
                )}
              </li>
            )
          }
          if (row.state === 'removed') {
            return (
              <li key={row.id} data-offer-id={row.id}>
                <span className="bank-suggestion-state">Removed </span>
                <span className="bank-suggestion-title">
                  <MathText bareMath>{row.title}</MathText>
                </span>
              </li>
            )
          }
          return (
            <li key={row.id} data-offer-id={row.id}>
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
          )
        })}
      </ul>
      {!!more.length && (
        <button type="button" className="bank-suggestion-more" onClick={onRevealMore}>
          +{more.length} more in the Bank
        </button>
      )}
    </div>
  )
}

export const inlineSuggestionUndoMs = inlineUndoMs
