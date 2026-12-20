import { useId, useMemo, useState } from 'react'
import { BookOpen, Bookmark, Command as CommandIcon, FileText, LayoutGrid, Sparkles } from 'lucide-react'
import {
  bankEntryDetail,
  bankLookupItems,
  commands,
  commandsFor,
  ensureWorkspace,
  isPracticeCopy,
  matchCommands,
  nextCheckpointBlock,
  quickItems,
  searchWithPage,
  stepAt,
  usableBankEntries,
  type Command,
  type CommandId,
  type PaletteScope,
  type QuickItem,
} from '../app'
import type { BankEntry, Subject } from '../contracts'
import { MathText } from './MathText'
import { Modal } from './StudySetup'
import './palette.css'

type Row = {
  key: string
  command?: Command
  item?: QuickItem
  entry?: BankEntry
  everything?: boolean
  note?: string
  disabled?: string
}

const icons = { upload: FileText, saved: Bookmark, desk: LayoutGrid, bank: BookOpen }

// During a live Beat attempt, searching the bank answers lookups from kept entries only,
// just as the desk Bank module does. Browsing with no query still shows every allowed entry.
function hasOpenAttempt(data: Subject): boolean {
  return ensureWorkspace(data).modules.some(
    (module) =>
      module.open &&
      !module.minimized &&
      module.kind === 'activity' &&
      module.tool.kind === 'beat' &&
      !isPracticeCopy(module) &&
      !!stepAt(data, module) &&
      !!nextCheckpointBlock(module.tool, module.work.beat, { practice: false }),
  )
}

// The ⌘K / ⌘O panel. Opening something here is a local action: it places a card on the desk
// and sends nothing to the teacher. Teacher commands are marked so their cost is never a surprise.
// Opened from an answer field it is scoped to the bank, and choosing an entry reads it beside
// the answer instead of typing it in.
export function CommandPalette({
  data,
  scope,
  unavailable,
  close,
  run,
  pick,
  lookup,
  everything,
  mention,
  initialQuery,
  lookupOnly,
}: {
  data: Subject
  scope: PaletteScope
  unavailable: (id: CommandId) => string | undefined
  close: () => void
  run: (command: Command) => void
  pick: (item: QuickItem, page?: number) => void
  /** The chosen entry and the palette's live query, which a no-field answer keeps as its question. */
  lookup?: (entry: BankEntry, query: string) => void
  everything?: () => void
  mention?: (item: QuickItem) => void
  /** A query to start with, e.g. the words after /f. */
  initialQuery?: string
  /** The room's exact open-attempt flag; when omitted the room snapshot decides. */
  lookupOnly?: boolean
}) {
  const [query, setQuery] = useState(initialQuery ?? '')
  const [active, setActive] = useState(0)
  const list = useId()
  const items = useMemo(() => quickItems(data), [data])
  const available = useMemo(() => commandsFor(data), [data])
  const bankById = useMemo(() => new Map((data.bank ?? []).map((entry) => [entry.id, entry] as const)), [data.bank])
  const attempt = useMemo(() => lookupOnly ?? hasOpenAttempt(data), [lookupOnly, data])
  const searching = !!query.trim()
  const searchable = useMemo(
    () =>
      attempt && searching
        ? items.filter((item) => item.kind !== 'bank' || bankById.get(item.entryId ?? '')?.status === 'confirmed')
        : items,
    [attempt, searching, items, bankById],
  )
  const found = searchWithPage(searchable, query)
  const bankLookup = useMemo(
    () => (scope === 'bank' ? bankLookupItems(data.bank ?? [], query, data) : { entries: [] }),
    [scope, data, query],
  )
  const bank = bankLookup.entries
  const confirmed = useMemo(
    () => (scope === 'bank' ? usableBankEntries([...(data.bank ?? [])]) : []),
    [scope, data.bank],
  )
  const q = query.trim().toLowerCase().replace(/^\//, '')
  const rows: Row[] = [
    // The same order the composer's slash list uses: a slash prefix first, then a word from
    // a title, so typing "today" reaches /today rather than "Start today's review".
    ...(scope === 'all'
      ? matchCommands(q, available)
          .filter((c) => c.id !== 'commands')
          .map((c) => ({ key: 'c:' + c.id, command: c, disabled: unavailable(c.id) }))
      : []),
    ...(scope === 'bank' ? bank.slice(0, 40).map((entry) => ({ key: 'b:' + entry.id, entry })) : []),
    // The empty state has to be a row: the escape row below would otherwise hide it.
    ...(scope === 'bank' && !bank.length
      ? [
          {
            key: 'none',
            note:
              bankLookup.reason ??
              (confirmed.length
                ? 'No kept entry matches. Only entries you have kept appear here.'
                : 'Nothing kept in your bank yet.'),
          },
        ]
      : []),
    ...(scope === 'bank'
      ? [{ key: 'more', everything: true }]
      : found.results.slice(0, 40).map((item) => ({ key: item.key, item }))),
  ]
  const current = Math.min(active, Math.max(0, rows.length - 1))
  function activate(row: Row | undefined, asMention = false) {
    if (!row || row.disabled) return
    if (row.everything) {
      // Stay open: the same query now reaches commands, files and saved items.
      everything?.()
      return
    }
    close()
    if (row.command) run(row.command)
    else if (row.entry) lookup?.(row.entry, query)
    else if (row.item && row.item.kind !== 'bank' && asMention && mention) mention(row.item)
    else if (row.item?.kind === 'bank') {
      const entry = row.item.entryId ? bankById.get(row.item.entryId) : undefined
      // A bank entry opens through the same path as a lookup so the room can focus the exact
      // entry id, respect a sitting's sheet rule, and record reference help on an open attempt.
      if (entry && lookup) lookup(entry, query)
      else pick(row.item)
    } else if (row.item) pick(row.item, row.item.kind === 'upload' ? found.page : undefined)
  }
  return (
    <Modal
      title={scope === 'bank' ? 'Look up in your bank' : scope === 'all' ? 'Commands' : 'Open'}
      close={close}
      className="palette"
    >
      <div className="palette-search">
        {scope === 'bank' ? (
          <BookOpen aria-hidden="true" />
        ) : scope === 'all' ? (
          <CommandIcon aria-hidden="true" />
        ) : (
          <FileText aria-hidden="true" />
        )}
        <input
          type="search"
          required
          role="combobox"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={rows[current] ? list + '-' + current : undefined}
          aria-label={
            scope === 'bank'
              ? 'Search your bank'
              : scope === 'all'
                ? 'Search commands, files and saved items'
                : 'Search files, saved items and bank entries'
          }
          placeholder={
            scope === 'bank'
              ? 'Search formulas, constants, definitions…'
              : scope === 'all'
                ? 'Type a command, file or saved item…'
                : 'Open a file, saved item or bank entry… (add p.12 for a page)'
          }
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              // Close the panel only; a running reply keeps going.
              e.preventDefault()
              close()
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const step = e.key === 'ArrowDown' ? 1 : -1
              setActive((current + step + rows.length) % Math.max(1, rows.length))
            } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              activate(rows[current], e.shiftKey)
            }
          }}
        />
      </div>
      <ul className="palette-list" role="listbox" id={list} aria-label="Results">
        {rows.map((row, index) => {
          const Icon = row.note
            ? null
            : row.everything
              ? CommandIcon
              : row.command
                ? row.command.uses === 'teacher'
                  ? Sparkles
                  : CommandIcon
                : row.entry
                  ? BookOpen
                  : icons[row.item!.kind]
          return (
            <li
              key={row.key}
              id={list + '-' + index}
              role="option"
              aria-selected={row.note ? undefined : index === current}
              aria-disabled={row.disabled || row.note ? true : undefined}
              className={row.note ? 'palette-empty' : index === current ? 'active' : undefined}
              onMouseMove={() => setActive(index)}
              onClick={(e) => activate(row, e.shiftKey)}
            >
              {row.note ? (
                <span className="palette-label">{row.note}</span>
              ) : (
                <>
                  {Icon && <Icon aria-hidden="true" />}
                  <span className="palette-label">
                    {row.everything ? (
                      <>
                        Search everything instead
                        <small>Commands, files and saved items</small>
                      </>
                    ) : row.command ? (
                      row.command.title
                    ) : row.entry ? (
                      <>
                        <MathText>{row.entry.title}</MathText>
                        <small>{bankEntryDetail(row.entry)}</small>
                      </>
                    ) : (
                      <MathText>{row.item!.label}</MathText>
                    )}
                    {row.command && (
                      <small>
                        {row.disabled ??
                          '/' + row.command.slash + (row.command.uses === 'teacher' ? ' · asks your teacher' : '')}
                      </small>
                    )}
                    {row.item && (
                      <small>{row.item.detail + (row.item.kind === 'upload' && found.page ? ' · open at page ' + found.page : '')}</small>
                    )}
                  </span>
                  {row.command?.keys && <kbd>{row.command.keys}</kbd>}
                </>
              )}
            </li>
          )
        })}
        {!rows.length && (
          <li className="palette-empty">
            {scope === 'bank'
              ? (bankLookup.reason ?? 'No kept entry matches. Only entries you have kept appear here.')
              : 'Nothing matches. Saved items, files, bank entries and cards on your desk appear here.'}
          </li>
        )}
      </ul>
      <small className="palette-hint">
        {scope === 'bank'
          ? 'Enter reads it beside your answer · Esc closes · Nothing is typed into your answer'
          : 'Enter opens' +
            (mention && rows[current]?.item?.kind !== 'bank' ? ' · Shift+Enter mentions it in your message' : '') +
            ' · Esc closes · Opening never messages your teacher'}
      </small>
    </Modal>
  )
}

export function SaveDialog({
  title,
  suggested,
  close,
  save,
}: {
  title: string
  suggested: string
  close: () => void
  save: (name: string) => void
}) {
  const [name, setName] = useState(suggested)
  return (
    <Modal title={title} close={close} className="palette save-dialog">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          close()
          save(name)
        }}
      >
        <label>
          Name
          <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <small>You choose the name. Teacher replies never rename what you save. Find it later with ⌘O.</small>
        <div className="study-line">
          <button type="button" className="outline" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!name.trim()}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}
