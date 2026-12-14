import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Printer, Search } from 'lucide-react'
import type { BankEntry, BankKind, Subject } from '../contracts'
import {
  buildSheet,
  matchesSheetTopic,
  maxSheetEntries,
  searchBank,
  sheetRule,
  usableBankEntries,
} from '../app'
import { MathText } from './MathText'
import { Modal } from './StudySetup'
import './sheet.css'

const kindLabels: Record<BankKind, string> = {
  formula: 'Formula',
  constant: 'Constant',
  table: 'Table',
  definition: 'Definition',
  rule: 'Rule',
}

// What the room gives the panel. Saving runs through `app/sheet.ts` in the room, which
// keeps the History chip, the Undo and the announcement. A refusal comes back in the
// sheet's own words; nothing here contacts the teacher.
export type SheetActions = {
  data: Subject
  // A topic from "/sheet [topic]". It narrows the first picks and the preview.
  topic?: string
  close: () => void
  save: (entryIds: string[]) => string | undefined
}

function entryTopics(entries: BankEntry[]): [string, BankEntry[]][] {
  const groups = new Map<string, BankEntry[]>()
  for (const entry of entries) {
    const topic = entry.topic?.trim() || 'No topic'
    const list = groups.get(topic)
    if (list) list.push(entry)
    else groups.set(topic, [entry])
  }
  return [...groups]
}

// The learner's picks when the panel opens. A saved sheet is theirs, including any id
// that has since gone: the panel keeps it long enough to say it dropped off. With a
// topic, the stored picks that fit it open first; if none do, its confirmed entries do.
function openingPicks(data: Subject, topic: string | undefined): string[] {
  const confirmed = usableBankEntries(data.bank ?? [])
  const stored = data.sheet?.entryIds
  if (!topic) return stored ?? confirmed.map((entry) => entry.id)
  const byId = new Map(confirmed.map((entry) => [entry.id, entry]))
  const fitting = (stored ?? []).filter((id) => {
    const entry = byId.get(id)
    return !entry || matchesSheetTopic(entry, topic)
  })
  return fitting.length ? fitting : confirmed.filter((entry) => matchesSheetTopic(entry, topic)).map((entry) => entry.id)
}

export function SheetPanel({ data, topic, close, save }: SheetActions) {
  const rule = sheetRule(data)
  const confirmed = useMemo(() => usableBankEntries(data.bank ?? []), [data.bank])
  const confirmedIds = useMemo(() => new Set(confirmed.map((entry) => entry.id)), [confirmed])
  const [picked, setPicked] = useState(() => openingPicks(data, topic))
  const [query, setQuery] = useState('')
  const [note, setNote] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const sheet = buildSheet(data, { topic, picked })
  const listed = query.trim() ? searchBank(confirmed, query).map((match) => match.entry) : confirmed
  const topics = entryTopics(listed)

  function toggle(entryId: string) {
    setNote('')
    setPicked((current) =>
      current.includes(entryId) ? current.filter((id) => id !== entryId) : current.length >= maxSheetEntries ? current : [...current, entryId],
    )
  }

  function move(entryId: string, by: -1 | 1) {
    setPicked((current) => {
      const at = current.indexOf(entryId)
      const to = at + by
      if (at < 0 || to < 0 || to >= current.length) return current
      const next = [...current]
      ;[next[at], next[to]] = [next[to]!, next[at]!]
      return next
    })
  }

  function keep() {
    // A pick that is no longer confirmed is not saved again, so the stored sheet stops
    // carrying an id that can never appear.
    const live = picked.filter((id, index) => confirmedIds.has(id) && picked.indexOf(id) === index)
    const refusal = save(live)
    setNote(refusal ?? (live.length ? 'Sheet saved.' : 'Sheet cleared.'))
  }

  function print() {
    document.body.classList.add('sheet-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('sheet-printing')
    }
  }

  useEffect(() => {
    search.current?.focus()
  }, [])

  return (
    <Modal title="Exam sheet" close={close} className="sheet-panel">
      <p className="sheet-rule">
        {rule.text ? <>Your class allows: <strong>{rule.text}</strong></> : 'Your class has no sheet rule, so this fits one side.'}
      </p>
      {rule.handwritten && (
        <p className="sheet-handwritten">Your class wants it handwritten. Print this as a guide and copy it out.</p>
      )}
      {!!sheet.dropped.length && (
        <p className="sheet-dropped" role="status">
          {sheet.dropped.length} picked {sheet.dropped.length === 1 ? 'entry is' : 'entries are'} no longer confirmed or
          in your bank, so {sheet.dropped.length === 1 ? 'it is' : 'they are'} not on the sheet.
        </p>
      )}
      <div className="sheet-layout">
        <section className="sheet-check" aria-label="Confirmed bank entries">
          <label className="sheet-search">
            <Search aria-hidden="true" />
            <input
              ref={search}
              type="search"
              aria-label="Search confirmed entries"
              placeholder="Search your confirmed entries"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {!confirmed.length ? (
            <p className="sheet-empty">
              Nothing confirmed in your bank yet. Confirm a formula there first, and it can go on the sheet.
            </p>
          ) : !listed.length ? (
            <p className="sheet-empty">No confirmed entry matches “{query.trim()}”.</p>
          ) : (
            topics.map(([name, entries]) => (
              <section key={name} className="sheet-topic" aria-label={name}>
                <h3>{name}</h3>
                {entries.map((entry) => {
                  const checked = picked.includes(entry.id)
                  return (
                    <label key={entry.id} className="sheet-pick">
                      <input type="checkbox" checked={checked} onChange={() => toggle(entry.id)} />
                      <span>
                        <strong><MathText>{entry.title}</MathText></strong>
                        <small>
                          {kindLabels[entry.kind]} · <MathText>{entry.body.length > 120 ? entry.body.slice(0, 120) + '…' : entry.body}</MathText>
                        </small>
                      </span>
                    </label>
                  )
                })}
              </section>
            ))
          )}
        </section>
        <section className="sheet-preview" aria-label="Sheet preview">
          <p className={sheet.over ? 'sheet-fill over' : 'sheet-fill'} role="status">{sheet.fill.words}</p>
          <div className="sheet-page">
            {!sheet.entries.length ? (
              <p className="sheet-empty">Tick an entry on the left to start the sheet.</p>
            ) : (
              sheet.groups.map((group) => (
                <section key={group.topic} className="sheet-page-topic">
                  <h3>{group.topic}</h3>
                  {group.kinds.map((kind) => (
                    <div key={kind.kind} className="sheet-page-kind">
                      <h4>{kindLabels[kind.kind]}</h4>
                      {kind.entries.map((entry) => (
                        <article key={entry.id} className="sheet-entry" aria-label={entry.title}>
                          <div className="sheet-entry-head">
                            <strong><MathText>{entry.title}</MathText></strong>
                            <span className="sheet-order">
                              <button
                                type="button"
                                className="icon"
                                aria-label={'Move ' + entry.title + ' up'}
                                disabled={picked.indexOf(entry.id) <= 0}
                                onClick={() => move(entry.id, -1)}
                              >
                                <ArrowUp />
                              </button>
                              <button
                                type="button"
                                className="icon"
                                aria-label={'Move ' + entry.title + ' down'}
                                disabled={picked.indexOf(entry.id) >= picked.length - 1}
                                onClick={() => move(entry.id, 1)}
                              >
                                <ArrowDown />
                              </button>
                            </span>
                          </div>
                          <p><MathText>{entry.body}</MathText></p>
                        </article>
                      ))}
                    </div>
                  ))}
                </section>
              ))
            )}
          </div>
        </section>
      </div>
      <div className="sheet-actions">
        <small className="sheet-note" role="status">{note}</small>
        <button type="button" className="outline" onClick={close}>Close</button>
        <button type="button" onClick={print}><Printer aria-hidden="true" />Print</button>
        <button type="button" className="primary" onClick={keep}>Save sheet</button>
      </div>
    </Modal>
  )
}
