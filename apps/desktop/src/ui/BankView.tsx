import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Pencil, Play, Search, Trash2 } from 'lucide-react'
import type { BankEntry, BankKind, BankSymbol, DrillOutcome } from '../contracts'
import { drillableEntries, outsideSitting, searchBank, verificationWarnings, type BankEdit, type SittingContext } from '../app'
import { formulaPigments } from './AnnotatedEquation'
import { MarkdownText, MathText } from './MathText'
import { SourceChip } from './SourceChip'
import { SurfaceBoundary } from './SurfaceBoundary'
import './bank-common.css'
import './bank.css'

// The drill is a focus view of its own: it loads only when the learner asks for it, so the
// Bank's list stays the page they opened.
const BankDrill = lazy(() => import('./BankDrill').then((module) => ({ default: module.BankDrill })))

// What the Bank needs from the room. Every change runs through `app/bank.ts` in the room,
// which keeps the History chip, the Undo and the announcement. An action returns the
// refusal in the bank's own words, or nothing when the change was kept.
export type BankActions = {
  entries: BankEntry[]
  moduleExists(id: string): boolean
  uploadExists(id: string): boolean
  openUpload(uploadId: string, page?: number): void
  openModule(moduleId: string): void
  confirm(entryId: string): string | undefined
  edit(entryId: string, patch: BankEdit): string | undefined
  remove(entryId: string): string | undefined
  pin?: (entryId: string, pinned: boolean) => string | undefined
  /** The token of the latest undoable change to this entry, if the room kept one. */
  undoToken?: (entryId: string) => string | undefined
  undo?: (token: string) => string | undefined
  /** Set when History undid a change, so the inline row for that exact change clears. */
  undone?: { token: string; nonce: number }
  // A drill writes only the last-drill hint on an entry: it is not evidence and never
  // moves a level. The room announces one chip when the session ends.
  drill(entryId: string, outcome: DrillOutcome): void
  finishDrill(count: number): void
}

type UndoRow = {
  entryId: string
  token: string
  title: string
  verb: 'Removed' | 'Kept'
  group: 'working' | BankKind
  index: number
  nonce: number
}

const inlineUndoMs = 10_000

const groups: readonly { kind: BankKind; label: string; one: string }[] = [
  { kind: 'formula', label: 'Formulas', one: 'Formula' },
  { kind: 'constant', label: 'Constants', one: 'Constant' },
  { kind: 'table', label: 'Tables', one: 'Table' },
  { kind: 'definition', label: 'Definitions', one: 'Definition' },
  { kind: 'rule', label: 'Rules', one: 'Rule' },
]

// The list shows the newest 200 and says how many more are waiting behind the search.
// Two hundred entry articles is already more than a learner reads in one pass.
const bankPageSize = 200

// The edit form keeps the symbols as the learner typed them: one "symbol: meaning" a line.
type Draft = {
  kind: BankKind
  title: string
  body: string
  symbols: string
  appliesWhen: string
  mistake: string
  topic: string
}

// 24 lines of a 60 character symbol, a separator and a 160 character meaning.
const symbolsTextLimit = 24 * 228

function draftOf(entry: BankEntry): Draft {
  return {
    kind: entry.kind,
    title: entry.title,
    body: entry.body,
    symbols: (entry.symbols ?? []).map((symbol) => symbol.symbol + ': ' + symbol.meaning).join('\n'),
    appliesWhen: entry.appliesWhen ?? '',
    mistake: entry.mistake ?? '',
    topic: entry.topic ?? '',
  }
}

// A line is "symbol: meaning". An em/en dash or equals sign also works, because that is how
// learners write symbols down. The earliest marker on the line wins, so "a = b — c" reads
// as `a` meaning `b — c` rather than a symbol called "a = b". Anything else is not a pair.
function splitSymbol(line: string): { symbol: string; meaning: string } | undefined {
  let best: RegExpExecArray | undefined
  for (const marker of [/ — /, / – /, /:\s/, /=/, /:/]) {
    const match = marker.exec(line)
    if (match && (!best || match.index < best.index)) best = match
  }
  if (!best) return undefined
  return { symbol: line.slice(0, best.index).trim(), meaning: line.slice(best.index + best[0].length).trim() }
}

// A problem is a sentence for the form, instead of saving half a glossary.
type SymbolsRead = { symbols: BankSymbol[] } | { problem: string }

const lineProblem = 'Each symbol line needs a symbol and a meaning, like μ(x): integrating factor.'

function readSymbols(text: string): SymbolsRead {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length > 24) return { problem: 'Keep symbols to 24 lines at most, one symbol a line.' }
  const symbols: BankSymbol[] = []
  for (const line of lines) {
    const pair = splitSymbol(line)
    if (!pair) return { problem: lineProblem }
    const { symbol, meaning } = pair
    if (!symbol || !meaning) return { problem: lineProblem }
    if (symbol.length > 60) return { problem: 'A symbol is too long (60 characters at most).' }
    if (meaning.length > 160) return { problem: 'A meaning is too long (160 characters at most).' }
    symbols.push({ symbol, meaning })
  }
  return { symbols }
}

function sameSymbols(left: BankSymbol[] | undefined, right: BankSymbol[] | undefined): boolean {
  const a = left ?? []
  const b = right ?? []
  return (
    a.length === b.length &&
    a.every(
      (symbol, i) =>
        symbol.symbol === b[i]!.symbol &&
        symbol.meaning === b[i]!.meaning &&
        symbol.color === b[i]!.color,
    )
  )
}

// What Save would write, and whether the entry already says exactly that. An unchanged
// save writes nothing, so it cannot quietly change a kept entry.
type Edit = {
  kind: BankKind
  title: string
  body: string
  symbols: BankSymbol[] | null
  appliesWhen: string | null
  mistake: string | null
  topic: string | null
}

function unchanged(entry: BankEntry, edit: Edit): boolean {
  return (
    entry.kind === edit.kind &&
    entry.title === edit.title &&
    entry.body === edit.body &&
    sameSymbols(entry.symbols, edit.symbols ?? undefined) &&
    (entry.appliesWhen ?? null) === edit.appliesWhen &&
    (entry.mistake ?? null) === edit.mistake &&
    (entry.topic ?? null) === edit.topic
  )
}

// `query` lets a host with its own search (the Library) drive this list, so there is one search box;
// `onQuery` lets Clear filters and Show them clear that search too.
export function BankView(
  props: (BankActions | { bank: BankActions }) & { subject?: SittingContext; query?: string; onQuery?: (query: string) => void },
) {
  const {
    entries,
    moduleExists,
    uploadExists,
    openUpload,
    openModule,
    confirm,
    edit,
    remove,
    pin: pinEntry,
    undoToken,
    undo: undoEntry,
    undone,
    drill,
    finishDrill,
  } = 'bank' in props ? props.bank : props
  const subject = props.subject ?? outsideSitting
  const [ownQuery, setOwnQuery] = useState('')
  const query = props.query ?? ownQuery
  const setQuery = (next: string) => (props.query === undefined ? setOwnQuery(next) : props.onQuery?.(next))
  const [kind, setKind] = useState('')
  const [unverifiedOnly, setUnverifiedOnly] = useState(false)
  const [form, setForm] = useState<{ id: string; draft: Draft }>()
  const [notice, setNotice] = useState<{ id: string; message: string }>()
  const [actionError, setActionError] = useState<string>()
  const [undoRow, setUndoRow] = useState<UndoRow>()
  const undoNonce = useRef(0)
  const undoButton = useRef<HTMLButtonElement>(null)
  const undoLineRef = useRef<HTMLParagraphElement>(null)
  const pendingFocus = useRef<{ entryId?: string; element?: HTMLElement } | undefined>(undefined)
  const restoreFocus = useRef<string | undefined>(undefined)
  const [drilling, setDrilling] = useState(false)
  const searchBox = useRef<HTMLInputElement>(null)
  const drillButton = useRef<HTMLButtonElement>(null)
  const wasDrilling = useRef(false)
  const headings = useRef(new Map<string, HTMLHeadingElement>())
  const order = useRef<string[]>([])
  // Closing the drill goes back to where it started: focus returns to the button that
  // opened it, not to the top of the page.
  useEffect(() => {
    if (wasDrilling.current && !drilling) drillButton.current?.focus()
    wasDrilling.current = drilling
  }, [drilling])
  const waiting = entries.filter((entry) => entry.status === 'unverified').length
  // The bank keeps its entries in the order they were added, so the last one is the newest.
  const newestFirst = entries
    .map((entry, at) => ({ entry, at }))
    .sort((a, b) => b.entry.createdAt - a.entry.createdAt || b.at - a.at)
    .map(({ entry }) => entry)
  const scoped = kind ? newestFirst.filter((entry) => entry.kind === kind) : newestFirst
  const matches = searchBank(scoped, query, { unverifiedOnly, subject })
  const total = matches.length
  const shown = matches.slice(0, bankPageSize).map((match) => match.entry)
  const removedRow = undoRow?.verb === 'Removed' ? undoRow : undefined
  const hiddenId = removedRow?.entryId
  const visibleShown = hiddenId ? shown.filter((entry) => entry.id !== hiddenId) : shown
  const editing = form && entries.some((entry) => entry.id === form.id) ? form : undefined
  useEffect(() => {
    order.current = visibleShown.map((entry) => entry.id)
  })
  useEffect(() => {
    if (!undoRow) return
    const timer = window.setTimeout(() => clearUndo(undoRow, true), inlineUndoMs)
    return () => window.clearTimeout(timer)
  }, [undoRow?.nonce])
  useEffect(() => {
    if (!undoRow) return
    undoButton.current?.focus()
  }, [undoRow?.nonce])
  useEffect(() => {
    if (!undone || !undoRow || undoRow.token !== undone.token) return
    clearUndo(undoRow, true)
  }, [undone?.nonce])
  useEffect(() => {
    if (undoRow || !pendingFocus.current) return
    const plan = pendingFocus.current
    pendingFocus.current = undefined
    const heading = plan.entryId ? headings.current.get(plan.entryId) : undefined
    const target = heading ?? plan.element ?? searchBox.current
    target?.focus()
  }, [undoRow, entries])
  useEffect(() => {
    const id = restoreFocus.current
    if (!id || undoRow) return
    if (!visibleShown.some((entry) => entry.id === id)) return
    restoreFocus.current = undefined
    headings.current.get(id)?.focus()
  }, [entries, undoRow, visibleShown])
  // After Save the learner's next move should be the next entry, not the body of the page.
  // Keep and Remove replace the row in place with its Undo notice and focus that Undo.
  function focusAfter(entryId: string) {
    const ids = order.current
    const at = ids.indexOf(entryId)
    const next = at >= 0 ? (ids[at + 1] ?? ids[at - 1]) : undefined
    const heading = next ? headings.current.get(next) : undefined
    if (heading) heading.focus()
    else searchBox.current?.focus()
  }
  // The next entry heading after an inline row that is going away, or the search box.
  function headingAfter(node: HTMLElement | null): HTMLElement | undefined {
    if (!node) return undefined
    return [...headings.current.values()].find(
      (heading) => !!(node.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING),
    )
  }
  // Clearing a row moves focus only when it was inside that row: to its own entry, else the
  // next row, else the search box. A click elsewhere never has its focus taken away.
  function clearUndo(row: UndoRow, moveFocus: boolean) {
    const hadFocus = !!undoLineRef.current?.contains(document.activeElement)
    if (moveFocus && hadFocus) {
      const own = headings.current.get(row.entryId)
      pendingFocus.current = own
        ? { entryId: row.entryId }
        : { element: headingAfter(undoLineRef.current) ?? searchBox.current ?? undefined }
    }
    setUndoRow(undefined)
  }
  function say(id: string, message: string | undefined) {
    setNotice(message ? { id, message } : undefined)
  }
  function placementFor(entry: BankEntry): Pick<UndoRow, 'group' | 'index'> {
    const working = entry.pinned && entry.status === 'confirmed'
    const list = shown.filter(
      (item) =>
        item.id !== hiddenId &&
        (working ? item.pinned && item.status === 'confirmed' : item.kind === entry.kind),
    )
    return {
      group: working ? 'working' : entry.kind,
      index: Math.max(0, list.findIndex((item) => item.id === entry.id)),
    }
  }
  function rememberUndo(entry: BankEntry, verb: 'Removed' | 'Kept') {
    if (!undoEntry) return
    const token = undoToken?.(entry.id)
    if (!token) return
    const placement = placementFor(entry)
    setActionError(undefined)
    setUndoRow({
      entryId: entry.id,
      token,
      title: entry.title,
      verb,
      ...placement,
      nonce: ++undoNonce.current,
    })
  }
  function undoLast() {
    if (!undoRow) return
    if (!undoEntry) {
      clearUndo(undoRow, true)
      return
    }
    const refusal = undoEntry(undoRow.token)
    if (refusal) {
      setActionError(refusal)
      clearUndo(undoRow, true)
      return
    }
    restoreFocus.current = undoRow.entryId
    setUndoRow(undefined)
  }
  const undoLine = (undo: UndoRow) => (
    <p className="bank-inline-undo" role="status" ref={undoLineRef}>
      <span>
        {undo.verb} <MathText bareMath>{undo.title}</MathText>
      </span>
      {' · '}
      <button type="button" ref={undoButton} className="bank-undo-btn" onClick={undoLast}>
        Undo
      </button>
    </p>
  )
  const renderUndoRow = (undo: UndoRow) => (
    <article key={'undo-' + undo.entryId + '-' + undo.nonce} className="bank-entry bank-entry-undo">
      {undoLine(undo)}
    </article>
  )
  function save(event: FormEvent, entryId: string, draft: Draft) {
    event.preventDefault()
    const title = draft.title.trim()
    const body = draft.body.trim()
    if (!title || !body) {
      say(entryId, 'Give the entry a title and its fact before saving.')
      return
    }
    const read = readSymbols(draft.symbols)
    if ('problem' in read) {
      say(entryId, read.problem)
      return
    }
    const current = entries.find((entry) => entry.id === entryId)
    // The edit form describes symbols as text, so keep each unchanged term's stored colour.
    const symbols = read.symbols.map((symbol, index) => {
      const prior =
        current?.symbols?.[index]?.symbol === symbol.symbol
          ? current.symbols[index]
          : current?.symbols?.find((item) => item.symbol === symbol.symbol)
      return prior?.color ? { ...symbol, color: prior.color } : symbol
    })
    const next: Edit = {
      kind: draft.kind,
      title,
      body,
      symbols: symbols.length ? symbols : null,
      appliesWhen: draft.appliesWhen.trim() || null,
      mistake: draft.mistake.trim() || null,
      topic: draft.topic.trim() || null,
    }
    if (current && unchanged(current, next)) {
      say(entryId, 'Nothing changed.')
      return
    }
    const refusal = edit(entryId, next)
    if (refusal) {
      say(entryId, refusal)
      return
    }
    setNotice(undefined)
    setActionError(undefined)
    setUndoRow(undefined)
    setForm(undefined)
    focusAfter(entryId)
  }
  const renderVisibleEntry = (entry: BankEntry) => {
    const draft = editing?.id === entry.id ? editing.draft : undefined
    const warnings = verificationWarnings(entry)
    const titleId = 'bank-entry-' + entry.id
    const keep = () => {
      const refusal = confirm(entry.id)
      say(entry.id, refusal)
      if (!refusal) rememberUndo(entry, 'Kept')
    }
    const removeEntry = () => {
      const refusal = remove(entry.id)
      say(entry.id, refusal)
      if (!refusal) rememberUndo(entry, 'Removed')
    }
    const togglePin = () => {
      const refusal = pinEntry?.(entry.id, !entry.pinned)
      say(entry.id, refusal)
      if (!refusal) {
        setUndoRow(undefined)
        setActionError(undefined)
      }
    }
    return (
      <article key={entry.id} className="bank-entry" aria-labelledby={titleId}>
        {draft ? (
          <form className="bank-form" onSubmit={(event) => save(event, entry.id, draft)}>
            <label>
              Kind
              <select
                value={draft.kind}
                onChange={(event) =>
                  setForm({ id: entry.id, draft: { ...draft, kind: event.target.value as BankKind } })
                }
              >
                {groups.map((choice) => (
                  <option key={choice.kind} value={choice.kind}>
                    {choice.one}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Title
              <input
                required
                maxLength={120}
                value={draft.title}
                onChange={(event) => setForm({ id: entry.id, draft: { ...draft, title: event.target.value } })}
              />
            </label>
            <label>
              The fact itself
              <textarea
                required
                rows={3}
                maxLength={4000}
                value={draft.body}
                onChange={(event) => setForm({ id: entry.id, draft: { ...draft, body: event.target.value } })}
              />
            </label>
            <label>
              My note
              <input
                placeholder="What to watch for, in your words"
                maxLength={300}
                value={draft.mistake}
                onChange={(event) => setForm({ id: entry.id, draft: { ...draft, mistake: event.target.value } })}
              />
            </label>
            <label>
              Topic
              <input
                maxLength={300}
                value={draft.topic}
                onChange={(event) => setForm({ id: entry.id, draft: { ...draft, topic: event.target.value } })}
              />
            </label>
            <details className="bank-form-more" open={!!(entry.symbols?.length || entry.appliesWhen)}>
              <summary>More: symbols and when it applies</summary>
              <label>
                Symbols, one per line as symbol: meaning
                <textarea
                  rows={3}
                  maxLength={symbolsTextLimit}
                  value={draft.symbols}
                  placeholder={'μ(x): integrating factor'}
                  onChange={(event) => setForm({ id: entry.id, draft: { ...draft, symbols: event.target.value } })}
                />
              </label>
              <label>
                Applies when
                <input
                  maxLength={300}
                  value={draft.appliesWhen}
                  onChange={(event) => setForm({ id: entry.id, draft: { ...draft, appliesWhen: event.target.value } })}
                />
              </label>
            </details>
            {notice?.id === entry.id && <p role="alert">{notice.message}</p>}
            <div className="bank-actions">
              <button type="button" onClick={() => { setForm(undefined); setNotice(undefined) }}>
                Cancel
              </button>
              <button className="primary" type="submit">Save</button>
            </div>
          </form>
        ) : (
          <>
            <header>
              <h3
                id={titleId}
                tabIndex={-1}
                ref={(node) => {
                  if (node) headings.current.set(entry.id, node)
                  else headings.current.delete(entry.id)
                }}
              >
                <MathText bareMath>{entry.title}</MathText>
              </h3>
              {entry.status === 'unverified' && (
                <span className="bank-status" data-status={entry.status}>
                  Suggested
                </span>
              )}
              {entry.pinned && <span className="bank-module-pinned">Pinned</span>}
            </header>
            {undoRow?.verb === 'Kept' && undoRow.entryId === entry.id && undoLine(undoRow)}
            <MarkdownText bareMath className="bank-fact">{entry.body}</MarkdownText>
            {!!entry.symbols?.length && (
              <ul className="bank-symbols">
                {entry.symbols.map((symbol, index) => (
                  <li
                    key={index}
                    className={'symbol-card pigment-' + (symbol.color ?? formulaPigments[index % formulaPigments.length]!)}
                  >
                    <span className="symbol-term">
                      <MathText bareMath>{symbol.symbol}</MathText>
                    </span>
                    <span className="visually-hidden">: </span>
                    <span className="symbol-meaning">
                      <MathText bareMath>{symbol.meaning}</MathText>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {entry.appliesWhen && (
              <p className="bank-note">
                <strong>Applies when</strong> <MathText bareMath>{entry.appliesWhen}</MathText>
              </p>
            )}
            {entry.mistake && (
              <p className="bank-note bank-mistake">
                <strong>My note</strong> <MathText bareMath>{entry.mistake}</MathText>
              </p>
            )}
            {!!warnings.length && (
              <div className="bank-warnings">
                {warnings.map((warning) => (
                  <p key={warning.kind}>{warning.message}</p>
                ))}
              </div>
            )}
            {notice?.id === entry.id && <p role="alert">{notice.message}</p>}
            <footer>
              <SourceChip
                source={entry.source}
                moduleExists={moduleExists}
                uploadExists={uploadExists}
                openUpload={openUpload}
                openModule={openModule}
              />
              <div className="bank-actions">
                {entry.status === 'unverified' && (
                  <button className="primary" onClick={keep}>
                    Keep
                  </button>
                )}
                {pinEntry && entry.status === 'confirmed' && (
                  <button onClick={togglePin}>{entry.pinned ? 'Unpin' : 'Pin'}</button>
                )}
                <button onClick={() => { setNotice(undefined); setForm({ id: entry.id, draft: draftOf(entry) }) }}>
                  <Pencil />Edit
                </button>
                <button onClick={removeEntry}>
                  <Trash2 />Remove
                </button>
              </div>
            </footer>
          </>
        )}
      </article>
    )
  }
  const drillable = drillableEntries(entries).length
  if (drilling) {
    return (
      <section className="bank" aria-label="Bank">
        <SurfaceBoundary close={() => setDrilling(false)}>
          <Suspense fallback={<p role="status">Loading the drill…</p>}>
            <BankDrill entries={entries} subject={subject} record={drill} finish={finishDrill} close={() => setDrilling(false)} />
          </Suspense>
        </SurfaceBoundary>
      </section>
    )
  }
  return (
    <section className="bank" aria-label="Bank">
      {!!waiting && (
        <div className="bank-queue">
          <p>
            {waiting} {waiting === 1 ? 'suggestion' : 'suggestions'} to keep or remove
          </p>
          <button
            className="outline"
            aria-pressed={unverifiedOnly}
            onClick={() => {
              if (unverifiedOnly) setUnverifiedOnly(false)
              else {
                // The queue is what it says: clear the search and kind so the count matches.
                setQuery('')
                setKind('')
                setUnverifiedOnly(true)
              }
            }}
          >
            {unverifiedOnly ? 'Show all' : 'Show them'}
          </button>
        </div>
      )}
      {!!waiting && (
        <p className="bank-rule">
          <small>Suggestions are not used to check your answers until you keep them.</small>
        </p>
      )}
      <div className="bank-tools">
        {props.query === undefined && (
          <label>
            <Search />
            <input
              ref={searchBox}
              type="search"
              aria-label="Search the bank"
              placeholder="Search the bank"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
        <select aria-label="Filter by kind" value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="">All kinds</option>
          {groups.map((group) => (
            <option key={group.kind} value={group.kind}>
              {group.label}
            </option>
          ))}
        </select>
        <button aria-pressed={unverifiedOnly} onClick={() => setUnverifiedOnly(!unverifiedOnly)}>
          Suggested
        </button>
        <button
          ref={drillButton}
          className="outline bank-drill-open"
          disabled={!drillable}
          aria-describedby={!drillable && entries.length ? 'bank-drill-hint' : undefined}
          title={!drillable && entries.length ? 'Keep an entry to drill it.' : undefined}
          onClick={() => setDrilling(true)}
        >
          <Play /> Drill {drillable}
        </button>
      </div>
      {!drillable && !!entries.length && (
        <p className="bank-note" id="bank-drill-hint">
          Keep an entry to drill it.
        </p>
      )}
      {actionError && <p role="alert">{actionError}</p>}
      {total > shown.length && (
        <p className="bank-more" role="status">
          Showing {shown.length} of {total}. Keep typing to narrow.
        </p>
      )}
      {!entries.length ? (
        removedRow ? (
          <div className="bank-entries">{renderUndoRow(removedRow)}</div>
        ) : (
          <div className="bank-empty">
            <h2>Nothing in your bank yet</h2>
            <p>Add a formula from a Beat with Add to bank, or keep a definition your teacher suggests.</p>
          </div>
        )
      ) : !shown.length ? (
        <>
          {removedRow && <div className="bank-entries">{renderUndoRow(removedRow)}</div>}
          <div className="bank-empty">
            <h2>No matching entries</h2>
            {unverifiedOnly && !waiting ? (
              <p>No suggestions waiting.</p>
            ) : (
              <button
                className="outline"
                onClick={() => {
                  setQuery('')
                  setKind('')
                  setUnverifiedOnly(false)
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {(() => {
            const workingItems = visibleShown.filter(
              (entry) => entry.pinned && entry.status === 'confirmed',
            )
            if (!workingItems.length && removedRow?.group !== 'working') return null
            const nodes = workingItems.map((entry) => renderVisibleEntry(entry))
            if (removedRow?.group === 'working') {
              nodes.splice(Math.min(removedRow.index, nodes.length), 0, renderUndoRow(removedRow))
            }
            return (
              <section className="bank-group bank-working" aria-label="Pinned">
                <h2>Pinned</h2>
                <div className="bank-entries">{nodes}</div>
              </section>
            )
          })()}
          {groups.map((group) => {
            const items = visibleShown.filter(
              (entry) =>
                entry.kind === group.kind && !(entry.pinned && entry.status === 'confirmed'),
            )
            const undoHere = removedRow?.group === group.kind
            if (!items.length && !undoHere) return null
            const nodes = items.map((entry) => renderVisibleEntry(entry))
            if (removedRow && undoHere) {
              nodes.splice(Math.min(removedRow.index, nodes.length), 0, renderUndoRow(removedRow))
            }
            return (
              <section key={group.kind} className="bank-group" aria-label={group.label}>
                <h2>{group.label}</h2>
                <div className="bank-entries">
                  {nodes}
                </div>
              </section>
            )
          })}
        </>
      )}
    </section>
  )
}
