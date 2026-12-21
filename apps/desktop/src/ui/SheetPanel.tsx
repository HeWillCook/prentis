import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Printer, Search } from 'lucide-react'
import type { BankEntry, BankKind, Subject } from '../contracts'
import {
  buildSheet,
  matchesSheetTopic,
  maxSheetEntries,
  plainText,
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
  // A topic from "/sheet [topic]". It filters the checklist and the preview; the learner's
  // saved picks always keep the rest of the sheet.
  topic?: string
  close: () => void
  // Returns what to tell the learner, or undefined when the room announced the save.
  save: (entryIds: string[]) => string | undefined
  // Renders in place as a page section instead of a modal. Used only by dev review labs.
  inline?: boolean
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

// The learner's picks when the panel opens. With no saved sheet yet the sheet starts with
// every kept entry that fits ticked, so the preview is the sheet they could bring; they
// untick anything they will not. A saved sheet is theirs exactly, including any id that has
// since gone, so the panel can say it dropped off.
function openingPicks(data: Subject): string[] {
  if (data.sheet) return [...data.sheet.entryIds]
  return usableBankEntries(data.bank ?? [])
    .slice(0, maxSheetEntries)
    .map((entry) => entry.id)
}

export function SheetPanel({ data, topic, close, save, inline = false }: SheetActions) {
  const rule = sheetRule(data)
  const confirmed = useMemo(() => usableBankEntries(data.bank ?? []), [data.bank])
  const confirmedIds = useMemo(() => new Set(confirmed.map((entry) => entry.id)), [confirmed])
  const [picked, setPicked] = useState(() => openingPicks(data))
  const [query, setQuery] = useState('')
  const [note, setNote] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const previewPage = useRef<HTMLDivElement>(null)
  // The sheet as a save would keep it, and the topic's view of it. The fill describes the
  // whole sheet, because one page has to hold the entries the topic filter hides.
  const sheet = buildSheet(data, { picked })
  const view = topic ? buildSheet(data, { topic, picked }) : sheet
  const shown = query.trim() ? searchBank(confirmed, query, { subject: data }).map((match) => match.entry) : confirmed
  const listed = topic ? shown.filter((entry) => matchesSheetTopic(entry, topic)) : shown
  const topics = entryTopics(listed)

  function bulk(select: boolean) {
    const ids = new Set(listed.map((entry) => entry.id))
    const next = picked.filter((id) => confirmedIds.has(id) && (select || !ids.has(id)))
    if (select) for (const id of ids) if (!next.includes(id)) next.push(id)
    const kept = next.slice(0, maxSheetEntries)
    const added = kept.filter((id) => !picked.includes(id)).length
    const removed = picked.filter((id) => confirmedIds.has(id) && !kept.includes(id)).length
    setPicked(kept)
    if (next.length > maxSheetEntries) setNote('A sheet holds up to ' + maxSheetEntries + ' entries.')
    else if (added) setNote(`Added ${added} ${added === 1 ? 'entry' : 'entries'}.`)
    else if (removed) setNote(`Removed ${removed} ${removed === 1 ? 'entry' : 'entries'}.`)
    else setNote('')
  }

  function toggle(entryId: string) {
    setNote('')
    if (picked.includes(entryId)) {
      setPicked(picked.filter((id) => id !== entryId))
      return
    }
    if (picked.length >= maxSheetEntries) {
      setNote(`A sheet holds up to ${maxSheetEntries} entries.`)
      return
    }
    setPicked([...picked, entryId])
  }

  function move(entryId: string, by: -1 | 1) {
    setNote('')
    const at = picked.indexOf(entryId)
    const to = at + by
    if (at < 0 || to < 0 || to >= picked.length) return
    const next = [...picked]
    ;[next[at], next[to]] = [next[to]!, next[at]!]
    setPicked(next)
  }

  function keep() {
    // A pick that is no longer confirmed is not saved again, so the stored sheet stops
    // carrying an id that can never appear.
    const live = picked.filter((id, index) => confirmedIds.has(id) && picked.indexOf(id) === index)
    const problem = save(live)
    setNote(problem ?? (live.length ? 'Sheet saved.' : 'Sheet cleared.'))
  }

  // The print-only class stays until the system print finishes: removing it straight after
  // window.print() would take the sheet's paper away while the page is still drawing.
  function print(mode: 'sheet' | 'checklist') {
    if (!view.entries.length) {
      setNote('Nothing to print yet.')
      return
    }
    document.body.classList.add('sheet-printing')
    if (mode === 'checklist') document.body.classList.add('sheet-checklist')
    let surface: HTMLDivElement | undefined
    if (inline) {
      // Inline panels live inside Beat containment, which clips a fixed-position page and
      // drags the Beat chrome into the print. Copy just the selected preview to a top-level
      // print surface so paper carries the sheet and nothing else.
      const page = previewPage.current?.cloneNode(true) as HTMLElement | undefined
      if (!page) {
        document.body.classList.remove('sheet-printing', 'sheet-checklist')
        return
      }
      document.querySelectorAll('.sheet-print-inline').forEach((node) => node.remove())
      page.querySelectorAll('.sheet-order').forEach((node) => node.remove())
      surface = document.createElement('div')
      surface.className = 'sheet-print-inline'
      surface.setAttribute('aria-hidden', 'true')
      surface.appendChild(page)
      document.body.appendChild(surface)
      document.body.classList.add('sheet-inline-printing')
    }
    const done = () => {
      document.body.classList.remove('sheet-printing', 'sheet-checklist', 'sheet-inline-printing')
      surface?.remove()
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    try {
      window.print()
    } catch (error) {
      done()
      throw error
    }
  }

  useEffect(() => {
    if (!inline) search.current?.focus()
  }, [inline])

  const assumption = rule.sides === 'unknown'
  const body = (
    <>
      {inline && <h3 className="sheet-inline-title">Exam sheet</h3>}
      <p className="sheet-rule">
        {rule.allowed
          ? rule.text
            ? <>Your class allows: <strong>{rule.text}</strong></>
            : 'Your class has no sheet rule, so this fits one side.'
          : <>Your class’s rule: <strong>{rule.text}</strong></>}
      </p>
      {!rule.allowed ? (
        <>
          <p className="sheet-banned" role="status">Your class doesn’t allow a sheet.</p>
          <div className="sheet-actions">
            <button type="button" className="outline" onClick={close}>Close</button>
          </div>
        </>
      ) : (
        <>
          {!data.sheet && picked.length > 0 && (
            <p className="sheet-start" role="status">
              Starting with your {picked.length} kept {picked.length === 1 ? 'entry' : 'entries'}. Untick any you won’t bring.
            </p>
          )}
          {rule.handwritten && (
            <p className="sheet-handwritten">Your class wants it handwritten. Print this as a guide and copy it out.</p>
          )}
          {assumption && (
            <p className="sheet-assumption">I couldn’t tell how much room your class allows. Check the rule.</p>
          )}
          {!!sheet.dropped.length && (
            <p className="sheet-dropped" role="status">
              {sheet.dropped.length} picked {sheet.dropped.length === 1 ? 'entry is' : 'entries are'} no longer kept or
              in your bank, so {sheet.dropped.length === 1 ? 'it is' : 'they are'} not on the sheet.
            </p>
          )}
          <div className="sheet-layout">
            <section className="sheet-check" aria-label="Your kept Bank entries">
              <h2 className="sheet-check-title">
                Your kept Bank entries
                <small>{confirmed.length} kept</small>
              </h2>
              <label className="sheet-search">
                <Search aria-hidden="true" />
                <input
                  ref={search}
                  type="search"
                  aria-label="Search kept entries"
                  placeholder="Search your kept entries"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <div className="sheet-bulk">
                <strong aria-live="polite">{sheet.entries.length} selected</strong>
                <button type="button" disabled={!listed.length} onClick={() => bulk(true)}>Select shown</button>
                <button type="button" disabled={!listed.length} onClick={() => bulk(false)}>Clear shown</button>
              </div>
              {!confirmed.length ? (
                <p className="sheet-empty">
                  Nothing kept in your bank yet. Keep a formula there first, and it can go on the sheet.
                </p>
              ) : !listed.length ? (
                <p className="sheet-empty">
                  {query.trim() ? <>No kept entry matches “{query.trim()}”.</> : <>No kept entry is under “{topic}”.</>}
                </p>
              ) : (
                topics.map(([name, entries]) => (
                  <section key={name} className="sheet-topic" aria-label={name === 'No topic' ? 'Kept entries' : name}>
                    {name !== 'No topic' && <h3>{name}</h3>}
                    {entries.map((entry) => {
                      const checked = picked.includes(entry.id)
                      const title = plainText(entry.title) || entry.title
                      return (
                        <label key={entry.id} className="sheet-pick">
                          <input
                            type="checkbox"
                            aria-label={title}
                            checked={checked}
                            onChange={() => toggle(entry.id)}
                          />
                          <span>
                            <strong><MathText bareMath>{entry.title}</MathText></strong>
                            <small>
                              {kindLabels[entry.kind]} · <MathText bareMath>{entry.body.length > 120 ? entry.body.slice(0, 120) + '…' : entry.body}</MathText>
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
              <div
                className={'sheet-meter' + (sheet.over ? ' over' : '')}
                role="meter"
                aria-label={assumption ? 'Sheet fill, assuming one side' : 'Sheet fill'}
                aria-valuemin={0}
                aria-valuemax={Math.max(1, Math.round(sheet.fill.budgetLines))}
                aria-valuenow={Math.min(
                  Math.max(1, Math.round(sheet.fill.budgetLines)),
                  Math.round(sheet.fill.lines),
                )}
              >
                <span style={{ width: `${Math.min(100, sheet.fill.ratio * 100)}%` }} />
              </div>
              <p className={sheet.over ? 'sheet-fill over' : 'sheet-fill'} role="status">
                {assumption && 'Assuming one side. '}
                {sheet.fill.words}
              </p>
              <strong className="sheet-preview-title">Print preview</strong>
              <div ref={previewPage} className="sheet-page">
                {!view.entries.length ? (
                  <p className="sheet-empty">
                    {topic
                      ? 'Nothing under “' + topic + '” is on the sheet yet.'
                      : 'Nothing on the sheet yet. Tick entries to add them.'}
                  </p>
                ) : (
                  view.groups.map((group) => (
                    <section key={group.topic} className="sheet-page-topic">
                      <h3>{group.topic}</h3>
                      {group.kinds.map((kind) => (
                        <div key={kind.kind} className="sheet-page-kind">
                          <h4>{kindLabels[kind.kind]}</h4>
                          {kind.entries.map((entry) => (
                            <article key={entry.id} className="sheet-entry" aria-label={plainText(entry.title) || entry.title}>
                              <div className="sheet-entry-head">
                                <strong><MathText bareMath>{entry.title}</MathText></strong>
                                <span className="sheet-order">
                                  <button
                                    type="button"
                                    className="icon"
                                    aria-label={'Move ' + (plainText(entry.title) || entry.title) + ' up'}
                                    disabled={picked.indexOf(entry.id) <= 0}
                                    onClick={() => move(entry.id, -1)}
                                  >
                                    <ArrowUp />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon"
                                    aria-label={'Move ' + (plainText(entry.title) || entry.title) + ' down'}
                                    disabled={picked.indexOf(entry.id) >= picked.length - 1}
                                    onClick={() => move(entry.id, 1)}
                                  >
                                    <ArrowDown />
                                  </button>
                                </span>
                              </div>
                              <p><MathText bareMath>{entry.body}</MathText></p>
                              {(entry.kind === 'rule' || entry.kind === 'definition') && entry.appliesWhen && (
                                <p className="sheet-applies">
                                  <strong>Applies when</strong> <MathText bareMath>{entry.appliesWhen}</MathText>
                                </p>
                              )}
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
            <button type="button" onClick={() => print('sheet')}><Printer aria-hidden="true" />Print the sheet</button>
            {rule.handwritten && (
              <button type="button" onClick={() => print('checklist')}><Printer aria-hidden="true" />Print a checklist</button>
            )}
            <button type="button" className="primary" onClick={keep}>Save sheet</button>
          </div>
        </>
      )}
    </>
  )
  if (inline) {
    return (
      <section className="sheet-panel sheet-panel-inline" aria-label="Exam sheet">
        {body}
      </section>
    )
  }
  return (
    <Modal title="Exam sheet" close={close} className="sheet-panel">
      {body}
    </Modal>
  )
}
