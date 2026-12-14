import { useState, type FormEvent } from 'react'
import { Pencil, Search, Trash2 } from 'lucide-react'
import type { BankEntry, BankKind, BankSymbol } from '../contracts'
import { bankEntryWarnings, searchBank, type BankEdit } from '../app'
import { MathText } from './MathText'
import { SourceChip } from './SourceChip'
import './bank.css'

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
}

const groups: readonly { kind: BankKind; label: string }[] = [
  { kind: 'formula', label: 'Formulas' },
  { kind: 'constant', label: 'Constants' },
  { kind: 'table', label: 'Tables' },
  { kind: 'definition', label: 'Definitions' },
  { kind: 'rule', label: 'Rules' },
]

function kindName(kind: BankKind) {
  return groups.find((group) => group.kind === kind)?.label ?? 'Entries'
}

// The edit form keeps the symbols as the learner typed them: one "symbol: meaning" a line.
type Draft = {
  title: string
  body: string
  symbols: string
  appliesWhen: string
  mistake: string
  topic: string
}

function draftOf(entry: BankEntry): Draft {
  return {
    title: entry.title,
    body: entry.body,
    symbols: (entry.symbols ?? []).map((symbol) => symbol.symbol + ' — ' + symbol.meaning).join('\n'),
    appliesWhen: entry.appliesWhen ?? '',
    mistake: entry.mistake ?? '',
    topic: entry.topic ?? '',
  }
}

// A line is "symbol — meaning". A colon or an equals sign also works, because that is how
// learners write symbols down. Anything else is not a pair, so the form can say so.
function splitSymbol(line: string): { symbol: string; meaning: string } | undefined {
  for (const marker of [/ — /, / – /, /:\s/, /=/, /:/]) {
    const match = marker.exec(line)
    if (match) {
      return { symbol: line.slice(0, match.index).trim(), meaning: line.slice(match.index + match[0].length).trim() }
    }
  }
  return undefined
}

// null means a line was not a symbol and its meaning, so the form can say so instead of
// saving half a glossary.
function readSymbols(text: string): BankSymbol[] | null {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const symbols: BankSymbol[] = []
  for (const line of lines) {
    const pair = splitSymbol(line)
    if (!pair) return null
    const { symbol, meaning } = pair
    if (!symbol || !meaning || symbol.length > 60 || meaning.length > 160) return null
    symbols.push({ symbol, meaning })
  }
  return symbols
}

export function BankView({ entries, moduleExists, uploadExists, openUpload, openModule, confirm, edit, remove }: BankActions) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [unverifiedOnly, setUnverifiedOnly] = useState(false)
  const [form, setForm] = useState<{ id: string; draft: Draft }>()
  const [notice, setNotice] = useState<{ id: string; message: string }>()
  const waiting = entries.filter((entry) => entry.status === 'unverified').length
  const filtered = searchBank(entries, query, { unverifiedOnly })
    .map((match) => match.entry)
    .filter((entry) => !kind || entry.kind === kind)
  const editing = form && entries.some((entry) => entry.id === form.id) ? form : undefined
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
    const symbols = readSymbols(draft.symbols)
    if (symbols === null) {
      say(entryId, 'Each symbol line needs a symbol and a meaning, like μ(x): integrating factor.')
      return
    }
    const refusal = edit(entryId, {
      title,
      body,
      symbols: symbols.length ? symbols : null,
      appliesWhen: draft.appliesWhen.trim() || null,
      mistake: draft.mistake.trim() || null,
      topic: draft.topic.trim() || null,
    })
    if (refusal) {
      say(entryId, refusal)
      return
    }
    setNotice(undefined)
    setForm(undefined)
  }
  return (
    <section className="bank" aria-label="Bank">
      {!!waiting && (
        <div className="bank-queue">
          <p>
            {waiting} {waiting === 1 ? 'entry' : 'entries'} waiting for you to confirm
          </p>
          <button className="outline" disabled={unverifiedOnly} onClick={() => setUnverifiedOnly(true)}>
            {unverifiedOnly ? 'Showing them' : 'Show them'}
          </button>
        </div>
      )}
      <p className="bank-rule">
        <small>Unconfirmed entries are never used to check your answers.</small>
      </p>
      <div className="bank-tools">
        <label>
          <Search />
          <input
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
          Not yet confirmed
        </button>
      </div>
      {!entries.length ? (
        <div className="bank-empty">
          <h2>Nothing in your bank yet</h2>
          <p>Add a formula from a Beat with Add to bank, or keep a definition your teacher proposes.</p>
        </div>
      ) : !filtered.length ? (
        <div className="bank-empty">
          <h2>No matching entries</h2>
          {unverifiedOnly && !waiting ? (
            <p>Every entry in your bank is confirmed.</p>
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
          const items = filtered.filter((entry) => entry.kind === group.kind)
          if (!items.length) return null
          return (
            <section key={group.kind} className="bank-group" aria-label={group.label}>
              <h2>{group.label}</h2>
              <div className="bank-entries">
                {items.map((entry) => {
                  const draft = editing?.id === entry.id ? editing.draft : undefined
                  const warnings = entry.status === 'unverified' ? bankEntryWarnings(entry) : []
                  const titleId = 'bank-entry-' + entry.id
                  return (
                    <article key={entry.id} className="bank-entry" aria-labelledby={titleId}>
                      {draft ? (
                        <form className="bank-form" onSubmit={(event) => save(event, entry.id, draft)}>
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
                            <h3 id={titleId}><MathText>{entry.title}</MathText></h3>
                            <span className="bank-status" data-status={entry.status}>
                              {entry.status === 'confirmed' ? 'Confirmed' : 'Not yet confirmed'}
                            </span>
                          </header>
                          <p className="bank-fact"><MathText>{entry.body}</MathText></p>
                          {!!entry.symbols?.length && (
                            <ul className="bank-symbols">
                              {entry.symbols.map((symbol, index) => (
                                <li key={index}>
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
                                <button className="primary" onClick={() => say(entry.id, confirm(entry.id))}>
                                  Confirm
                                </button>
                              )}
                              <button onClick={() => { setNotice(undefined); setForm({ id: entry.id, draft: draftOf(entry) }) }}>
                                <Pencil />Edit
                              </button>
                              <button onClick={() => say(entry.id, remove(entry.id))}>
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
