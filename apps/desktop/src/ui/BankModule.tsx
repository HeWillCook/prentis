import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import type { BankEntry } from '../contracts'
import { formulaText, normalize, searchBank } from '../app'
import { AnnotatedEquation, formulaPigments } from './AnnotatedEquation'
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

type Folded = { folded: string; start: number[]; end: number[] }

// The same normalization `searchBank` uses for stored text, with each normalized character
// mapped back to its span in the original text so highlights land on Greek letters, LaTeX
// commands and accented symbols alike.
function foldedText(text: string): Folded {
  let folded = ''
  const start: number[] = []
  const end: number[] = []
  const emit = (out: string, from: number, to: number) => {
    for (const ch of out) {
      folded += ch
      start.push(from)
      end.push(to)
    }
  }
  const accent = /\\(?:bar|overline|hat|widehat|tilde|widetilde|vec)\s*\{?\s*([a-zA-Z])\s*\}?/gi
  let i = 0
  while (i < text.length) {
    accent.lastIndex = i
    const accented = accent.exec(text)
    if (accented && accented.index === i) {
      emit(normalize(accented[0]), i, i + accented[0].length)
      i += accented[0].length
      continue
    }
    if (text[i] === '\\') {
      const command = /^\\[a-zA-Z]+/.exec(text.slice(i))
      if (command) {
        emit(' ' + normalize(command[0]) + ' ', i, i + command[0].length)
        i += command[0].length
        continue
      }
    }
    const code = text.codePointAt(i)!
    const char = String.fromCodePoint(code)
    const plain = char.normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    if (/[α-ω]/.test(plain)) {
      emit(' ' + normalize(char) + ' ', i, i + char.length)
    } else if (/^[a-z0-9]+$/.test(plain)) {
      emit(plain, i, i + char.length)
    } else {
      emit(' ', i, i + char.length)
    }
    i += char.length
  }
  return { folded, start, end }
}

function highlightTerms(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean)
}

function HighlightedText({ text, terms }: { text: string; terms: string[] }): ReactNode {
  if (!terms.length) return text
  const { folded, start, end } = foldedText(text)
  const ranges: [number, number][] = []
  for (const term of terms) {
    let from = 0
    while (term && from <= folded.length) {
      const found = folded.indexOf(term, from)
      if (found < 0) break
      const first = start[found] ?? 0
      const endIndex = found + term.length
      const last = endIndex - 1
      const finish = last >= 0 && last < end.length ? end[last]! : text.length
      ranges.push([first, Math.max(first + 1, finish)])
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
  merged.forEach(([rangeStart, rangeEnd], i) => {
    if (rangeStart > cursor) out.push(text.slice(cursor, rangeStart))
    out.push(<mark key={i}>{text.slice(rangeStart, rangeEnd)}</mark>)
    cursor = rangeEnd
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
    entry.source.label,
  ]
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const findHit = (text: string) => {
    const { folded, start } = foldedText(text)
    for (const term of terms) {
      const found = term ? folded.indexOf(term) : -1
      if (found >= 0) return start[found] ?? 0
    }
    return -1
  }
  const text = candidates.find((candidate) => findHit(candidate) >= 0) ?? candidates[0] ?? ''
  if (!terms.length || text.length <= 220) return text.slice(0, 240)
  const hit = findHit(text)
  if (hit < 0) return text.slice(0, 220) + (text.length > 220 ? '…' : '')
  const from = Math.max(0, hit - 70)
  const to = Math.min(text.length, hit + 160)
  return (from > 0 ? '…' : '') + text.slice(from, to) + (to < text.length ? '…' : '')
}

export function BankModule({
  entries,
  request,
  highlight,
  onClose,
  onEntryRead,
  onRemove,
  onConfirm,
  lookupOnly,
}: {
  entries: readonly BankEntry[]
  request?: BankModuleRequest
  highlight?: BankModuleHighlight
  onClose: () => void
  /** Called when the learner actually expands a confirmed entry: that is reading a reference. */
  onEntryRead?: (entry: BankEntry) => void
  /** Removes an entry through the room's saved-change plumbing; returns a refusal in words. */
  onRemove?: (entryId: string) => string | undefined
  /** Keeps a suggestion through the room's saved-change plumbing; returns a refusal in words. */
  onConfirm?: (entryId: string) => string | undefined
  /** During an open attempt the bank's search answers lookups from confirmed entries only. */
  lookupOnly?: boolean
}) {
  const [query, setQuery] = useState(request?.query ?? '')
  const [appliedQuery, setAppliedQuery] = useState(request?.query ?? '')
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [flash, setFlash] = useState<string>()
  const [notice, setNotice] = useState<{ id: string; message: string }>()
  const input = useRef<HTMLInputElement>(null)
  const items = useRef(new Map<string, HTMLElement>())
  const lastRequest = useRef<number | undefined>(undefined)
  const lastHighlight = useRef<number | undefined>(undefined)

  // Typing waits a moment before searching a full bank; /f and highlighting apply at once.
  useEffect(() => {
    if (query === appliedQuery) return
    const timer = window.setTimeout(() => setAppliedQuery(query), 120)
    return () => window.clearTimeout(timer)
  }, [query, appliedQuery])

  function commitQuery(next: string) {
    setQuery(next)
    setAppliedQuery(next)
    setActive(0)
  }

  const terms = useMemo(() => highlightTerms(appliedQuery), [appliedQuery])
  const searching = terms.length > 0
  const confirmedEntries = useMemo(() => entries.filter((entry) => entry.status === 'confirmed'), [entries])
  const unconfirmedEntries = useMemo(() => entries.filter((entry) => entry.status !== 'confirmed'), [entries])
  const ordered = useMemo(() => {
    if (searching) {
      const confirmed = searchBank(confirmedEntries, appliedQuery).map((match) => match.entry)
      if (lookupOnly) return confirmed
      const unconfirmed = searchBank(unconfirmedEntries, appliedQuery).map((match) => match.entry)
      return [...confirmed, ...unconfirmed]
    }
    const byPinThenTime = (list: readonly BankEntry[]) =>
      [...list].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt - a.createdAt)
    return [...byPinThenTime(confirmedEntries), ...byPinThenTime(unconfirmedEntries)]
  }, [appliedQuery, confirmedEntries, lookupOnly, searching, unconfirmedEntries])
  // Keep the module responsive on a full 2,000-entry bank: show up to 200 of each group,
  // so kept entries can never bury the suggested section.
  const confirmedShown = ordered.filter((entry) => entry.status === 'confirmed').slice(0, 200)
  const unconfirmedShown = ordered.filter((entry) => entry.status !== 'confirmed').slice(0, 200)
  const shown = [...confirmedShown, ...unconfirmedShown]

  useEffect(() => {
    if (!request || lastRequest.current === request.nonce) return
    lastRequest.current = request.nonce
    commitQuery(request.query)
    if (request.focus !== false) input.current?.focus({ preventScroll: true })
  }, [request])

  useEffect(() => {
    if (active < shown.length) return
    setActive(shown.length ? shown.length - 1 : 0)
  }, [active, shown.length])

  useEffect(() => {
    if (!highlight || lastHighlight.current === highlight.nonce) return
    lastHighlight.current = highlight.nonce
    const id = highlight.entryId
    commitQuery('')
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

  function toggle(entry: BankEntry) {
    const opening = !expanded.has(entry.id)
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(entry.id)) next.delete(entry.id)
      else next.add(entry.id)
      return next
    })
    if (opening && entry.status === 'confirmed') onEntryRead?.(entry)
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
      toggle(current)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (query) commitQuery('')
      else onClose()
    }
  }

  const status = searching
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
    if (query) commitQuery('')
    else onClose()
  }

  const renderEntry = (entry: BankEntry, index: number) => {
    const open = expanded.has(entry.id)
    const titleId = 'bank-module-title-' + entry.id
    const bodyId = 'bank-module-body-' + entry.id
    const titleIsMath = /[$\\]/.test(entry.title)
    const suggested = entry.status !== 'confirmed'
    const formulaSymbols = entry.kind === 'formula' ? entry.symbols ?? [] : []
    const annotated = open && formulaSymbols.length > 0
    const trimmedBody = entry.body.trim()
    const display = annotated ? /^\$\$([\s\S]*?)\$\$/.exec(trimmedBody) : null
    const formulaRest =
      annotated && display && !trimmedBody.slice(display[0].length).includes('$$')
        ? trimmedBody.slice(display[0].length).trim()
        : ''
    const parts = formulaSymbols.map((symbol, i) => ({
      symbol: symbol.symbol,
      label: symbol.meaning,
      color: formulaPigments[i % formulaPigments.length]!,
    }))
    const act = (run: ((id: string) => string | undefined) | undefined) => {
      const refusal = run?.(entry.id)
      setNotice(refusal ? { id: entry.id, message: refusal } : undefined)
    }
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
              onClick={() => toggle(entry)}
            >
              {titleIsMath ? <MathText>{entry.title}</MathText> : <HighlightedText text={entry.title} terms={terms} />}
            </button>
          </h3>
          <div className="bank-module-end">
            <div className="bank-module-badges">
              {entry.pinned && <span className="bank-module-pinned">Pinned</span>}
              {suggested && (
                <span className="bank-status" data-status={entry.status}>
                  Suggested
                </span>
              )}
            </div>
            <div className="bank-module-actions">
              {suggested && (
                <button type="button" className="bank-module-action" onClick={() => act(onConfirm)}>
                  Keep
                </button>
              )}
              <button type="button" className="bank-module-action" onClick={() => act(onRemove)}>
                Remove
              </button>
            </div>
          </div>
        </header>
        {notice?.id === entry.id && (
          <p className="bank-module-notice" role="alert">
            {notice.message}
          </p>
        )}
        {searching && (
          <p className="bank-module-snippet">
            <HighlightedText text={snippetOf(entry, terms)} terms={terms} />
          </p>
        )}
        {open && (
          <div id={bodyId} className="bank-module-body">
            {annotated ? (
              <>
                <div className="bank-formula">
                  <AnnotatedEquation
                    latex={formulaText(entry.body)}
                    parts={parts}
                    label={entry.title}
                    showMissing={false}
                  />
                </div>
                {formulaRest && <MarkdownText>{formulaRest}</MarkdownText>}
              </>
            ) : (
              <MarkdownText>{entry.body}</MarkdownText>
            )}
            {annotated ? (
              <ul className="bank-formula-symbols" aria-label="Symbols in this formula">
                {formulaSymbols.map((symbol, i) => (
                  <li key={i} className={'bank-formula-symbol pigment-' + formulaPigments[i % formulaPigments.length]}>
                    <MathText>{symbol.symbol}</MathText>
                    {'\u00a0— '}
                    <MathText>{symbol.meaning}</MathText>
                  </li>
                ))}
              </ul>
            ) : (
              !!entry.symbols?.length && (
                <ul className="bank-symbols">
                  {entry.symbols.map((symbol, i) => (
                    <li key={i}>
                      <MathText>{symbol.symbol}</MathText>
                      {'\u00a0— '}
                      <MathText>{symbol.meaning}</MathText>
                    </li>
                  ))}
                </ul>
              )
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
  }

  const activeId = shown[active] ? 'bank-module-entry-' + shown[active]!.id : undefined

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
            aria-activedescendant={activeId}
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
              commitQuery('')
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
          <h2>No entries match “{appliedQuery.trim()}”</h2>
          <p>Try fewer words, a different spelling, or a symbol from the body. Nothing was sent to the teacher.</p>
          <button
            type="button"
            className="outline"
            onClick={() => {
              commitQuery('')
              input.current?.focus()
            }}
          >
            Clear search
          </button>
        </div>
      ) : (
        <>
          {!!confirmedShown.length && (
            <div className="bank-module-list">
              {confirmedShown.map((entry) => renderEntry(entry, shown.indexOf(entry)))}
            </div>
          )}
          {!!unconfirmedShown.length && (
            <section className="bank-module-suggested" aria-label="Suggested — keep or remove">
              <h2>Suggested — keep or remove</h2>
              <p className="bank-module-suggested-note">
                Suggested by your teacher or an import. They are not used to check your answers until you keep them.
              </p>
              <div className="bank-module-list">
                {unconfirmedShown.map((entry) => renderEntry(entry, shown.indexOf(entry)))}
              </div>
            </section>
          )}
        </>
      )}
    </section>
  )
}
