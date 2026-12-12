import { useId, type ReactNode, type Ref } from 'react'
import { ArrowUp, Square, X } from 'lucide-react'

type Props = {
  prefix?: string
  removePart?(): void
  value: string
  onChange(text: string): void
  onSend(): void
  onStop?(): void
  pending?: boolean
  inputRef?: Ref<HTMLTextAreaElement>
  children?: ReactNode
  label?: string
  autoFocus?: boolean
}

export function QuestionComposer({ value, onChange, onSend, onStop, pending, inputRef, children,
  label = 'Ask a question', autoFocus, prefix = '', removePart }: Props) {
  const prefixId = useId()
  const length = prefix.length + value.length
  const ready = !pending && !!value.trim() && length <= 1000
  return <form className="question-form" onSubmit={event => {
    event.preventDefault()
    if (ready) onSend()
  }}>
    {prefix && <button className="pinned" type="button" aria-label="Remove reference" onClick={removePart}>
      <span id={prefixId}>{prefix}</span><X /></button>}
    {length > 1000 && <p role="alert">The label and question exceed 1,000 characters. Remove the label or shorten the question by {length - 1000}.</p>}
    <textarea aria-label={label} aria-describedby={prefix ? prefixId : undefined} ref={inputRef} rows={2} autoFocus={autoFocus} placeholder="Ask a question…"
      maxLength={1000} value={value} onChange={event => onChange(event.target.value)}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
        event.preventDefault()
        if (!event.repeat && ready) onSend()
      }} />
    <div className="penbar">
      <div className="help">{children}</div>
      {pending ? <button key="stop" className="primary icon" type="button" aria-label="Stop" onClick={onStop}>
        <Square /></button> : <button key="send" type="submit" className="primary icon" disabled={!ready}
        aria-label="Send question"><ArrowUp /></button>}
    </div>
  </form>
}
