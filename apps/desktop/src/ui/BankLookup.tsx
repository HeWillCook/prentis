import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, X } from 'lucide-react'
import type { BankEntry } from '../contracts'
import { MarkdownText, MathText } from './MathText'
import './bank-lookup.css'

/**
 * A bank entry read beside an answer, never typed into it. It is not a dialog: the learner
 * keeps the answer in view, and Escape or Close returns focus there. Only the body scrolls, so
 * the title and the line saying whether this counts stay in view.
 */
export function BankLookup({
  id,
  entry,
  countsAsHelp,
  at,
  close,
  openInBank,
}: {
  /** Names the card for the answer field's aria-controls and aria-describedby. */
  id: string
  entry: BankEntry
  /** Whether this lookup counts as help for the attempt (it does unless the exam provides it). */
  countsAsHelp: boolean
  /** Where to sit: beside the answer field, in viewport coordinates. */
  at?: { top: number; left: number }
  close: () => void
  openInBank?: () => void
}) {
  const card = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    setHeight(card.current?.offsetHeight ?? 0)
  }, [entry])
  // Reading starts at the title, so the card's own Escape and Close are what a reader hears next.
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [entry.id])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      if (document.querySelector('dialog[open]')) return
      // Capture phase: closing the card is this key's whole job, even while a reply runs.
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [close])
  // Clamp with the height the card actually measured, so a tall entry never runs off screen.
  const top = at ? Math.max(8, Math.min(at.top, window.innerHeight - (height || 340) - 8)) : undefined
  return (
    <aside
      id={id}
      ref={card}
      className="bank-lookup"
      role="complementary"
      aria-label={'Bank · ' + entry.title}
      style={at ? { top, left: at.left } : undefined}
    >
      <div className="bank-lookup-head">
        <BookOpen aria-hidden="true" />
        <h2 className="bank-lookup-title" tabIndex={-1} ref={title}>
          <MathText bareMath>{entry.title}</MathText>
        </h2>
        <button type="button" className="icon" aria-label="Close reference" onClick={close}>
          <X aria-hidden="true" />
        </button>
      </div>
      {openInBank && (
        <button type="button" className="bank-lookup-open" onClick={openInBank}>
          Open in Bank
        </button>
      )}
      <small className="bank-lookup-note" role="status">
        {countsAsHelp
          ? 'Reading this counts as with reference, not independent.'
          : "Already checked: this lookup doesn't count."}
      </small>
      <div className="bank-lookup-scroll">
        <MarkdownText bareMath className="bank-lookup-body">{entry.body}</MarkdownText>
        {!!entry.symbols?.length && (
          <dl className="bank-lookup-symbols">
            {entry.symbols.map((symbol) => (
              <div key={symbol.symbol}>
                <dt>
                  <MathText bareMath>{symbol.symbol}</MathText>
                </dt>
                <dd>
                  <MathText bareMath>{symbol.meaning}</MathText>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {entry.appliesWhen && (
          <p className="bank-lookup-when">
            <span>Applies when</span> <MathText bareMath>{entry.appliesWhen}</MathText>
          </p>
        )}
        <small className="bank-lookup-source">{entry.source.label}</small>
      </div>
    </aside>
  )
}
