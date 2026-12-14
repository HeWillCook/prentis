import { useEffect, useRef } from 'react'
import { MessageCircle, Send, Square, Wand2, X } from 'lucide-react'
import type { ChatMessage } from '../contracts'
import { MathText } from './MathText'
import './module-chat.css'

/** The bubble in a module's corner. It shows how many messages the module's chat holds. */
export function ChatBubble({
  count,
  open,
  busy,
  onToggle,
  title,
  buttonRef,
}: {
  count: number
  open: boolean
  busy: boolean
  onToggle: () => void
  title: string
  buttonRef?: (el: HTMLButtonElement | null) => void
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={'module-chat-bubble' + (open ? ' open' : '') + (busy ? ' busy' : '')}
      aria-label={(open ? 'Close chat about ' : 'Chat about ') + title}
      aria-expanded={open}
      title="Quick questions about this module"
      onClick={onToggle}
    >
      <MessageCircle aria-hidden="true" />
      {count > 0 && <span className="module-chat-count">{count}</span>}
    </button>
  )
}

/**
 * A module's own chat. The learner's messages are only what they typed: the part they pointed
 * at shows as a removable label, and the module itself travels as background context.
 * Answers come quickly from a fast model and stream in; asking never changes the desk.
 */
export function ModuleChat({
  title,
  messages,
  streaming,
  busy,
  error,
  about,
  draft,
  disabled,
  canChange,
  onDraft,
  onClearAbout,
  onSend,
  onChange,
  onStop,
  onReveal,
  onClose,
}: {
  title: string
  messages: ChatMessage[]
  // The answer arriving right now, already held back where it would give away an answer.
  streaming?: string
  busy: boolean
  error?: string
  about?: string
  draft: string
  disabled?: string
  // Whether a request to change the module can go to the main teacher right now.
  canChange: boolean
  onDraft: (text: string) => void
  onClearAbout: () => void
  onSend: (text: string) => void
  onChange: (text: string) => void
  onStop: () => void
  onReveal: (index: number) => void
  onClose: () => void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    input.current?.focus({ preventScroll: true })
  }, [about])
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [messages.length, streaming])
  const text = draft.trim()
  const send = () => {
    if (text && !busy && !disabled) onSend(text)
  }
  return (
    <section className="module-chat" aria-label={'Chat about ' + title}>
      <header className="module-chat-head">
        <strong>Ask about this</strong>
        <button type="button" className="icon" aria-label="Close chat" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="module-chat-log" aria-busy={busy}>
        {!messages.length && !busy && (
          <p className="module-chat-empty">Ask anything about this module. Answers stay here, with the module.</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={'module-chat-msg from-' + m.from}>
            {m.about && <small className="module-chat-about">About {m.about}</small>}
            <div className="module-chat-text">
              <MathText>{m.text}</MathText>
            </div>
            {m.spoiler && (
              <button type="button" className="suggestion" onClick={() => onReveal(i)}>
                Show anyway
              </button>
            )}
          </div>
        ))}
        {busy && (
          <div className="module-chat-msg from-teacher pending">
            <div className="module-chat-text">{streaming ? <MathText>{streaming}</MathText> : <span className="module-chat-dots" aria-label="Answering">···</span>}</div>
          </div>
        )}
        {error && (
          <p className="module-chat-error" role="alert">
            {error}
          </p>
        )}
        <div ref={end} />
      </div>
      <div className="module-chat-compose">
        {about && (
          <span className="module-chat-chip">
            About <MathText>{about}</MathText>
            <button type="button" aria-label="Remove what this question is about" onClick={onClearAbout}>
              <X aria-hidden="true" />
            </button>
          </span>
        )}
        <div className="module-chat-row">
          <textarea
            ref={input}
            rows={1}
            value={draft}
            maxLength={4000}
            disabled={!!disabled}
            aria-label={'Question about ' + title}
            placeholder={disabled ?? 'Ask a quick question…'}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              }
            }}
          />
          {busy ? (
            <button type="button" className="icon" aria-label="Stop answer" onClick={onStop}>
              <Square aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="icon primary" aria-label="Send question" disabled={!text || !!disabled} onClick={send}>
              <Send aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          className="module-chat-change"
          disabled={!text || !canChange}
          title="Ask the main teacher to rewrite part of this module"
          onClick={() => text && onChange(text)}
        >
          <Wand2 aria-hidden="true" /> Change the module instead
        </button>
      </div>
    </section>
  )
}
