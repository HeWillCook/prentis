import type { BankEntry } from '../contracts'
import { MathText } from './MathText'

type Props = {
  entry: BankEntry
  disabled: boolean
  askTeacher: () => void
}

// What a lookup gets instead of a teacher turn: the confirmed entry itself, where it
// came from, and the way back to the teacher. It sits in the thread where a reply would.
export function BankAnswer({ entry, disabled, askTeacher }: Props) {
  return (
    <section className="bank-answer" aria-label="From your bank">
      <small className="bank-answer-from">From your bank · {entry.source.label}</small>
      <p className="bank-answer-title">
        <MathText>{entry.title}</MathText>
      </p>
      <p className="bank-answer-body">
        <MathText>{entry.body}</MathText>
      </p>
      {!!entry.symbols?.length && (
        <dl className="bank-answer-symbols">
          {entry.symbols.map((symbol, index) => (
            <div key={index}>
              <dt>
                <MathText>{symbol.symbol}</MathText>
              </dt>
              <dd>{symbol.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
      {entry.appliesWhen && (
        <p className="bank-answer-when">
          <strong>Applies when</strong> {entry.appliesWhen}
        </p>
      )}
      <p className="bank-answer-note">Answered from your bank. Nothing was sent.</p>
      <button className="suggestion" disabled={disabled} onClick={askTeacher}>
        Ask the teacher instead
      </button>
    </section>
  )
}
