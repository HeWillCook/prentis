import { useId, useMemo, useState } from 'react'
import { Bookmark, Command as CommandIcon, FileText, LayoutGrid, Sparkles } from 'lucide-react'
import { commandsFor, quickItems, searchWithPage, type Command, type CommandId, type QuickItem } from '../app'
import type { Subject } from '../contracts'
import { MathText } from './MathText'
import { Modal } from './StudySetup'
import './palette.css'

type Row = { key: string; command?: Command; item?: QuickItem; disabled?: string }

const icons = { upload: FileText, saved: Bookmark, desk: LayoutGrid }

// The ⌘K / ⌘O panel. Opening something here is a local action: it places a card on the desk
// and sends nothing to the teacher. Teacher commands are marked so their cost is never a surprise.
export function CommandPalette({
  data,
  scope,
  unavailable,
  close,
  run,
  pick,
  mention,
}: {
  data: Subject
  scope: 'all' | 'open'
  unavailable: (id: CommandId) => string | undefined
  close: () => void
  run: (command: Command) => void
  pick: (item: QuickItem, page?: number) => void
  mention?: (item: QuickItem) => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useId()
  const items = useMemo(() => quickItems(data), [data])
  const available = useMemo(() => commandsFor(data), [data])
  const found = searchWithPage(items, query)
  const q = query.trim().toLowerCase().replace(/^\//, '')
  const rows: Row[] = [
    ...(scope === 'all'
      ? available
          .filter((c) => c.id !== 'commands' && (!q || c.slash.startsWith(q) || c.title.toLowerCase().includes(q)))
          .map((c) => ({ key: 'c:' + c.id, command: c, disabled: unavailable(c.id) }))
      : []),
    ...found.results.slice(0, 40).map((item) => ({ key: item.key, item })),
  ]
  const current = Math.min(active, Math.max(0, rows.length - 1))
  function activate(row: Row | undefined, asMention = false) {
    if (!row || row.disabled) return
    close()
    if (row.command) run(row.command)
    else if (row.item && asMention && mention) mention(row.item)
    else if (row.item) pick(row.item, row.item.kind === 'upload' ? found.page : undefined)
  }
  return (
    <Modal title={scope === 'all' ? 'Commands' : 'Open'} close={close} className="palette">
      <div className="palette-search">
        {scope === 'all' ? <CommandIcon aria-hidden="true" /> : <FileText aria-hidden="true" />}
        <input
          type="search"
          required
          role="combobox"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={rows[current] ? list + '-' + current : undefined}
          aria-label={scope === 'all' ? 'Search commands, files and saved items' : 'Search files and saved items'}
          placeholder={scope === 'all' ? 'Type a command, file or saved item…' : 'Open a file or saved item… (add p.12 for a page)'}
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
          const Icon = row.command ? (row.command.uses === 'teacher' ? Sparkles : CommandIcon) : icons[row.item!.kind]
          return (
            <li
              key={row.key}
              id={list + '-' + index}
              role="option"
              aria-selected={index === current}
              aria-disabled={row.disabled ? true : undefined}
              className={index === current ? 'active' : undefined}
              onMouseMove={() => setActive(index)}
              onClick={(e) => activate(row, e.shiftKey)}
            >
              <Icon aria-hidden="true" />
              <span className="palette-label">
                {row.command ? row.command.title : <MathText>{row.item!.label}</MathText>}
                <small>
                  {row.command
                    ? row.disabled ??
                      '/' + row.command.slash + (row.command.uses === 'teacher' ? ' · asks your teacher' : '')
                    : row.item!.detail + (row.item!.kind === 'upload' && found.page ? ' · open at page ' + found.page : '')}
                </small>
              </span>
              {row.command?.keys && <kbd>{row.command.keys}</kbd>}
            </li>
          )
        })}
        {!rows.length && <li className="palette-empty">Nothing matches. Saved items, files and cards on your desk appear here.</li>}
      </ul>
      <small className="palette-hint">
        Enter opens{mention ? ' · Shift+Enter mentions it in your message' : ''} · Esc closes · Opening never messages your teacher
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
