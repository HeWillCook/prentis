import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import type { BankEntry } from '../contracts'
import { searchBank } from '../app'
import { MarkdownText, MathText } from './MathText'
import './bank-module.css'

export type BankModuleRequest = {
  query: string
  nonce: number
  focus?: boolean
}

export type BankModuleHighlight = {
  entryId: string
  nonce: number
}

function foldedText(text: string) {
  let folded = ''
  const map: number[] = []
  let at = 0
  for (const ch of text) {
    const start = at
    at += ch.length
    const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    for (const c of plain) {
      folded += c
      map.push(start)
    }
  }
  return { folded, map }
}

function highlightTerms(query: string): string[] {
  const cleaned = query
    .replace(/\\(?:bar|overline|hat|widehat|tilde|widetilde|vec)\s*\{?\s*([a-zA-Z])\s*\}?/g, '$1')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[_^{}$\\|~]/g, ' ')
  return cleaned
    .split(/[\s,.;:!?()]+/)
    .map((part) => part.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
    .filter(Boolean)
}

function HighlightedText({ text, terms }: { text: string; terms: string[] }): ReactNode {
  if (!terms.length) return text
  const { folded, map } = foldedText(text)
  const ranges: [number, number][] = []
  for (const term of terms) {
    let from = 0
    while (term && from <= folded.length) {
      const found = folded.indexOf(term, from)
      if (found < 0) break
      const start = map[found] ?? 0
      const endIndex = found + term.length
      const end = endIndex < map.length ? map[endIndex]! : text.length
      ranges.push([start, Math.max(start + 1, end)])
      from = found + term.length
    }
  }
  if (!ranges.length) return text
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }
  const out: ReactNode[] = []
  let cursor = 0
  merged.forEach(([start, end], i) => {
    if (start > cursor) out.push(text.slice(cursor, start))
    out.push(<mark key={i}>{text.slice(start, end)}</mark>)
    cursor = end
  })
  if (cursor < text.length) out.push(text.slice(cursor))
  return out
}

function snippetOf(entry: BankEntry, terms: string[]): string {
  const candidates = [
    entry.body,
    (entry.symbols ?? []).map((symbol) => `${symbol.symbol} — ${symbol.meaning}`).join(' · '),
    entry.appliesWhen ?? '',
    entry.topic ?? '',
    entry.mistake ?? '',
  ]
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const findHit = (text: string) => {
    const { folded, map } = foldedText(text)
    for (const term of terms) {
      const found = term ? folded.indexOf(term) : -1
      if (found >= 0) return map[found] ?? 0
    }
    return -1
  }
  const text = candidates.find((candidate) => findHit(candidate) >= 0) ?? candidates[0] ?? ''
  if (!terms.length || text.length <= 220) return text.slice(0, 240)
  const hit = findHit(text)
  if (hit < 0) return text.slice(0, 220) + (text.length > 220 ? '…' : '')
  const start = Math.max(0, hit - 70)
  const end = Math.min(text.length, hit + 160)
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}

export function BankModule({
  entries,
  request,
  highlight,
  onClose,
}: {
  entries: readonly BankEntry[]
  request?: BankModuleRequest
  highlight?: BankModuleHighlight
  onClose: () => void
}) {
  const [query, setQuery] = useState(request?.query ?? '')
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    if (!request?.query.trim()) return new Set()
    const first = searchBank([...entries], request.query)[0]?.entry
    return first ? new Set([first.id]) : new Set()
  })
  const [flash, setFlash] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  const items = useRef(new Map<string, HTMLElement>())
  const lastRequest = useRef<number | undefined>(undefined)
  const lastHighlight = useRef<number | undefined>(undefined)

  const terms = useMemo(() => highlightTerms(query), [query])
  const matches = useMemo(() => searchBank([...entries], query), [entries, query])
  const ordered = useMemo(() => {
    if (query.trim()) return matches.map((match) => match.entry)
    return [...entries].sort(
      (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt - a.createdAt,
    )
  }, [entries, matches, query])
  // Keep the module responsive on a full 2,000-entry bank: show the first 200 and say so.
  const shown = ordered.slice(0, 200)

  useEffect(() => {
    if (!request || lastRequest.current === request.nonce) return
    lastRequest.current = request.nonce
    setQuery(request.query)
    setActive(0)
    if (request.query.trim()) {
      const first = searchBank([...entries], request.query)[0]?.entry
      if (first) {
        setExpanded((prev) => (prev.has(first.id) ? prev : new Set(prev).add(first.id)))
      }
    }
    if (request.focus !== false) input.current?.focus({ preventScroll: true })
  }, [request, entries])

  useEffect(() => {
    if (active < shown.length) return
    setActive(shown.length ? shown.length - 1 : 0)
  }, [active, shown.length])

  useEffect(() => {
    if (!highlight || lastHighlight.current === highlight.nonce) return
    lastHighlight.current = highlight.nonce
    const id = highlight.entryId
    setExpanded((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
    setFlash(id)
    const timer = window.setTimeout(() => {
      setFlash((current) => (current === id ? undefined : current))
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [highlight])

  useEffect(() => {
    if (!flash) return
    const node = items.current.get(flash)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    node?.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
  }, [flash])

  useEffect(() => {
    const current = shown[active]
    if (current) items.current.get(current.id)?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function keyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((current) => (shown.length ? Math.min(shown.length - 1, current + 1) : 0))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current) => Math.max(0, current - 1))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const current = shown[active]
      if (!current) return
      setExpanded((prev) => (prev.has(current.id) ? prev : new Set(prev).add(current.id)))
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (query) {
        setQuery('')
        setActive(0)
      } else {
        onClose()
      }
    }
  }

  const status = query.trim()
    ? ordered.length
      ? `${ordered.length} ${ordered.length === 1 ? 'match' : 'matches'} of ${entries.length}` +
        (ordered.length > shown.length ? ` · showing ${shown.length}` : '')
      : `No matches of ${entries.length}`
    : entries.length
      ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} · ${entries.filter((entry) => entry.pinned).length} pinned` +
        (ordered.length > shown.length ? ` · showing ${shown.length}` : '')
      : ''

  function escapeOutsideInput(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.target === input.current) return
    event.preventDefault()
    event.stopPropagation()
    if (query) {
      setQuery('')
      setActive(0)
    } else {
      onClose()
    }
  }

  return (
    <section className="bank-module" aria-label="Bank entries" onKeyDown={escapeOutsideInput}>
      <div className="bank-module-tools">
        <label>
          <Search aria-hidden="true" />
          <input
            ref={input}
            type="search"
            aria-label="Search the bank"
            placeholder="Search titles, bodies, symbols, topics"
            value={query}
            maxLength={300}
            autoComplete="off"
            aria-activedescendant={shown[active] ? 'bank-module-entry-' + shown[active]!.id : undefined}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={keyDown}
          />
        </label>
        {query && (
          <button
            type="button"
            className="outline"
            onClick={() => {
              setQuery('')
              setActive(0)
              input.current?.focus()
            }}
          >
            Clear
          </button>
        )}
      </div>
      {status && <p className="bank-module-status" role="status">{status}</p>}
      {!entries.length ? (
        <div className="bank-module-empty">
          <h2>Nothing in your bank yet</h2>
          <p>Add a formula or table from a Beat with Add to bank. It will appear here, and you can search it by name or by words inside it.</p>
        </div>
      ) : !ordered.length ? (
        <div className="bank-module-empty">
          <h2>No entries match “{query.trim()}”</h2>
          <p>Try fewer words, a different spelling, or a symbol from the body. Nothing was sent to the teacher.</p>
          <button
            type="button"
            className="outline"
            onClick={() => {
              setQuery('')
              setActive(0)
              input.current?.focus()
            }}
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="bank-module-list">
          {shown.map((entry, index) => {
            const open = expanded.has(entry.id)
            const titleId = 'bank-module-title-' + entry.id
            const bodyId = 'bank-module-body-' + entry.id
            const titleIsMath = /[$\\]/.test(entry.title)
            return (
              <article
                key={entry.id}
                id={'bank-module-entry-' + entry.id}
                ref={(node) => {
                  if (node) items.current.set(entry.id, node)
                  else items.current.delete(entry.id)
                }}
                data-bank-entry-id={entry.id}
                aria-labelledby={titleId}
                className={
                  'bank-module-entry' +
                  (index === active ? ' is-active' : '') +
                  (flash === entry.id ? ' is-flash' : '')
                }
              >
                <header>
                  <h3 id={titleId}>
                    <button
                      type="button"
                      className="bank-module-toggle"
                      aria-expanded={open}
                      aria-controls={bodyId}
                      onClick={() => toggle(entry.id)}
                    >
                      {titleIsMath ? <MathText>{entry.title}</MathText> : <HighlightedText text={entry.title} terms={terms} />}
                    </button>
                  </h3>
                  <div className="bank-module-badges">
                    {entry.pinned && <span className="bank-module-pinned">Pinned</span>}
                    <span className="bank-status" data-status={entry.status}>
                      {entry.status === 'confirmed' ? 'Confirmed' : 'Not yet confirmed'}
                    </span>
                  </div>
                </header>
                {query.trim() && (
                  <p className="bank-module-snippet">
                    <HighlightedText text={snippetOf(entry, terms)} terms={terms} />
                  </p>
                )}
                {open && (
                  <div id={bodyId} className="bank-module-body">
                    <MarkdownText>{entry.body}</MarkdownText>
                    {!!entry.symbols?.length && (
                      <ul className="bank-symbols">
                        {entry.symbols.map((symbol, i) => (
                          <li key={i}>
                            <MathText>{symbol.symbol}</MathText> — <MathText>{symbol.meaning}</MathText>
                          </li>
                        ))}
                      </ul>
                    )}
                    {entry.appliesWhen && (
                      <p className="bank-note">
                        <strong>Applies when</strong> <MathText>{entry.appliesWhen}</MathText>
                      </p>
                    )}
                    {entry.mistake && (
                      <p className="bank-note bank-mistake">
                        <strong>Mistake I made</strong> <MathText>{entry.mistake}</MathText>
                      </p>
                    )}
                    {entry.topic && (
                      <p className="bank-note">
                        <strong>Topic</strong> <MathText>{entry.topic}</MathText>
                      </p>
                    )}
                    <small className="bank-module-source">{entry.source.label}</small>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
