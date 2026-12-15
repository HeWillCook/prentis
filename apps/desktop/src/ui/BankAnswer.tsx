import type { BankEntry } from '../contracts'
import { MarkdownText, MathText } from './MathText'

type Props = {
  // The live entry, or the snapshot the answer kept once that entry left the bank.
  entry: Pick<BankEntry, 'id' | 'title' | 'body' | 'source' | 'symbols' | 'appliesWhen'>
  // The bank no longer holds a confirmed entry to read from, so this is the answer as given.
  stale?: boolean
  disabled: boolean
  askTeacher: () => void
  openInBank?: () => void
  // Whether this answer was consulted while a checkpoint was open, so it counts as help.
  counted?: boolean
}

// What a lookup gets instead of a teacher turn: the confirmed entry itself, where it
// came from, and the way back to the teacher. It sits in the thread where a reply would.
export function BankAnswer({ entry, stale, disabled, askTeacher, openInBank, counted }: Props) {
  return (
    <section className="bank-answer" aria-label="From your bank" tabIndex={-1} data-bank-id={entry.id}>
      <small className="bank-answer-from">From your bank · {entry.source.label}</small>
      <h3 className="bank-answer-title">
        <MathText bareMath>{entry.title}</MathText>
      </h3>
      {stale && <small className="bank-answer-stale">(no longer in your bank)</small>}
      <MarkdownText bareMath className="bank-answer-body">{entry.body}</MarkdownText>
      {!!entry.symbols?.length && (
        <dl className="bank-answer-symbols">
          {entry.symbols.map((symbol, index) => (
            <div key={index}>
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
        <p className="bank-answer-when">
          <strong>Applies when</strong> <MathText bareMath>{entry.appliesWhen}</MathText>
        </p>
      )}
      <p className="bank-answer-note">Answered from your bank. Nothing was sent.</p>
      {counted && (
        <small className="bank-answer-counted">
          You have a question open, so this counts as with reference for it.
        </small>
      )}
      {openInBank && (
        <button className="suggestion" onClick={openInBank}>
          Open in Bank
        </button>
      )}
      <button className="suggestion" disabled={disabled} onClick={askTeacher}>
        Ask the teacher instead
      </button>
    </section>
  )
}
