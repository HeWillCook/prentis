import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Pencil, Play, Search, Trash2 } from 'lucide-react'
import type { BankEntry, BankKind, BankSymbol, DrillOutcome } from '../contracts'
import { drillableEntries, outsideSitting, searchBank, verificationWarnings, type BankEdit, type SittingContext } from '../app'
import { MarkdownText, MathText } from './MathText'
import { SourceChip } from './SourceChip'
import { SurfaceBoundary } from './SurfaceBoundary'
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
  // A drill writes only the last-drill hint on an entry: it is not evidence and never
  // moves a level. The room announces one chip when the session ends.
  drill(entryId: string, outcome: DrillOutcome): void
  finishDrill(count: number): void
}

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
    symbols: (entry.symbols ?? []).map((symbol) => symbol.symbol + ' — ' + symbol.meaning).join('\n'),
    appliesWhen: entry.appliesWhen ?? '',
    mistake: entry.mistake ?? '',
    topic: entry.topic ?? '',
  }
}

// A line is "symbol — meaning". A colon or an equals sign also works, because that is how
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

export function BankView({
  entries,
  moduleExists,
  uploadExists,
  openUpload,
  openModule,
  confirm,
  edit,
  remove,
  drill,
  finishDrill,
  subject,
}: BankActions & { subject?: SittingContext }) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [unverifiedOnly, setUnverifiedOnly] = useState(false)
  const [form, setForm] = useState<{ id: string; draft: Draft }>()
  const [notice, setNotice] = useState<{ id: string; message: string }>()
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
  const matches = searchBank(scoped, query, { unverifiedOnly, subject: subject ?? outsideSitting })
  const total = matches.length
  const shown = matches.slice(0, bankPageSize).map((match) => match.entry)
  const editing = form && entries.some((entry) => entry.id === form.id) ? form : undefined
  useEffect(() => {
    order.current = shown.map((entry) => entry.id)
  })
  // After a change the learner's next move should be the next entry, not the body of the
  // page. The heading is focused before the change is applied, so it survives the update.
  function focusAfter(entryId: string) {
    const ids = order.current
    const at = ids.indexOf(entryId)
    const next = at >= 0 ? ids[at + 1] : undefined
    const heading = next ? headings.current.get(next) : undefined
    if (heading) heading.focus()
    else searchBox.current?.focus()
  }
  function say(id: string, message: string | undefined) {
    setNotice(message ? { id, message } : undefined)
  }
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
    setForm(undefined)
    focusAfter(entryId)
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
      {total > shown.length && (
        <p className="bank-more" role="status">
          Showing {shown.length} of {total}. Keep typing to narrow.
        </p>
      )}
      {!entries.length ? (
        <div className="bank-empty">
          <h2>Nothing in your bank yet</h2>
          <p>Add a formula from a Beat with Add to bank, or keep a definition your teacher suggests.</p>
        </div>
      ) : !shown.length ? (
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
      ) : (
        groups.map((group) => {
          const items = shown.filter((entry) => entry.kind === group.kind)
          if (!items.length) return null
          return (
            <section key={group.kind} className="bank-group" aria-label={group.label}>
              <h2>{group.label}</h2>
              <div className="bank-entries">
                {items.map((entry) => {
                  const draft = editing?.id === entry.id ? editing.draft : undefined
                  const warnings = verificationWarnings(entry)
                  const titleId = 'bank-entry-' + entry.id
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
                            Symbols, one per line as symbol — meaning
                            <textarea
                              rows={3}
                              maxLength={symbolsTextLimit}
                              value={draft.symbols}
                              placeholder={'μ(x) — integrating factor'}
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
                          <label>
                            Mistake I made
                            <input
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
                          </header>
                          <MarkdownText bareMath className="bank-fact">{entry.body}</MarkdownText>
                          {!!entry.symbols?.length && (
                            <ul className="bank-symbols">
                              {entry.symbols.map((symbol, index) => (
                                <li key={index}>
                                  <MathText bareMath>{symbol.symbol}</MathText>
                                  {'\u00a0— '}
                                  <MathText bareMath>{symbol.meaning}</MathText>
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
                              <strong>Mistake I made</strong> <MathText bareMath>{entry.mistake}</MathText>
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
                                <button
                                  className="primary"
                                  onClick={() => {
                                    const refusal = confirm(entry.id)
                                    say(entry.id, refusal)
                                    if (!refusal) focusAfter(entry.id)
                                  }}
                                >
                                  Keep
                                </button>
                              )}
                              <button onClick={() => { setNotice(undefined); setForm({ id: entry.id, draft: draftOf(entry) }) }}>
                                <Pencil />Edit
                              </button>
                              <button
                                onClick={() => {
                                  const refusal = remove(entry.id)
                                  say(entry.id, refusal)
                                  if (!refusal) focusAfter(entry.id)
                                }}
                              >
                                <Trash2 />Remove
                              </button>
                            </div>
                          </footer>
                        </>
                      )}
                    </article>
                  )
                })}
              </div>
            </section>
          )
        })
      )}
    </section>
  )
}
