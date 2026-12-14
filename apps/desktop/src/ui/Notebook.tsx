import { useState } from 'react'
import { ArrowUpRight, BookmarkMinus, BookmarkPlus, PencilLine, Search, Trash2 } from 'lucide-react'
import { ensureWorkspace, notebookPages, quickItems, savedFor, savedItems } from '../app'
import type { SavedArtifact, Subject } from '../contracts'
import { MathText } from './MathText'
import { StaticDrawing } from './Illustration'
import { CanvasView } from './CanvasView'
import { Modal } from './StudySetup'

type Page=ReturnType<typeof notebookPages>[number]

function Reference({item,open,write,disabled}:{item:Page;open:()=>void;write:(body:string)=>void;disabled:boolean}){
 const [editing,setEditing]=useState(false)
 const {tool,work}=item
 const value=tool?.kind==='canvas'?work?.value??tool.control.start:undefined
 return <section className="reference">
  <h4><MathText>{item.title}</MathText></h4>
  <MathText>{item.body}</MathText>
  {tool?.kind==='canvas'&&<button disabled={disabled} title="Reopen drawing" aria-label={"Reopen "+item.title} className="snapshot" onClick={open}>
   <span><MathText>{tool.control.label}</MathText> · {value}</span>
   <StaticDrawing value>
    <CanvasView identity={'book:'+item.ti+':'+item.index} tool={tool} value={value!} change={()=>{}} preview/>
   </StaticDrawing>
  </button>}
  {editing?<textarea aria-label="Personal note" maxLength={4000} autoFocus placeholder="Add a note with Markdown or $math$…" value={item.annotation??''} onChange={e=>write(e.target.value)}/>:null}
  {item.annotation&&<div className="personal-note"><MathText>{item.annotation}</MathText></div>}
  <div className="study-line">
   <button onClick={()=>setEditing(!editing)}><PencilLine/>{editing?'Done':item.annotation?'Edit note':'Add a note'}</button>
   {item.available&&<button disabled={disabled} className="outline" onClick={open}>Continue here <ArrowUpRight/></button>}
  </div>
 </section>
}
type View = 'saved' | 'history'

function SavedRow({
  item,
  detail,
  onOpen,
  onRename,
  onRemove,
}: {
  item: SavedArtifact
  detail: string
  onOpen?: () => void
  onRename?: (name: string) => void
  onRemove?: () => void
}) {
  const [naming, setNaming] = useState<string>()
  const [removing, setRemoving] = useState(false)
  return (
    <div className="module-history-row saved-row">
      <div className="module-history-meta">
        {naming !== undefined ? (
          <input
            aria-label={'Rename ' + item.name}
            autoFocus
            maxLength={120}
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (naming.trim()) onRename?.(naming)
                setNaming(undefined)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setNaming(undefined)
              }
            }}
          />
        ) : (
          <strong>
            <MathText>{item.name}</MathText>
          </strong>
        )}
        <small>{detail}</small>
      </div>
      <div className="module-history-actions">
        {onOpen && (
          <button type="button" className="outline" onClick={onOpen}>
            Open <ArrowUpRight />
          </button>
        )}
        {onRename && naming === undefined && (
          <button type="button" className="icon" aria-label={'Rename ' + item.name} title="Rename" onClick={() => setNaming(item.name)}>
            <PencilLine />
          </button>
        )}
        {onRemove &&
          (removing ? (
            <button type="button" className="compact-confirm-remove" onClick={onRemove}>
              Confirm remove · History keeps your work
            </button>
          ) : (
            <button
              type="button"
              className="icon"
              aria-label={'Remove ' + item.name + ' from saved'}
              title="Remove from saved"
              onClick={() => setRemoving(true)}
            >
              <BookmarkMinus />
            </button>
          ))}
      </div>
    </div>
  )
}

export function Notebook({
  data,
  close,
  open,
  write,
  busy,
  onOpenModule,
  onDeleteModule,
  onOpenSaved,
  onRenameSaved,
  onRemoveSaved,
  onSaveModule,
}: {
  data: Subject
  close: () => void
  open: (ti: number, i: number) => void
  write: (ti: number, i: number, value: string) => void
  busy: boolean
  onOpenModule?: (moduleId: string) => void
  onDeleteModule?: (moduleId: string) => void
  onOpenSaved?: (savedId: string) => void
  onRenameSaved?: (savedId: string, name: string) => void
  onRemoveSaved?: (savedId: string) => void
  onSaveModule?: (moduleId: string) => void
}) {
  const [query, search] = useState('')
  const [deleting, confirmDelete] = useState('')
  const pages = notebookPages(data)
  const saved = savedItems(data)
  // Saved is the learner's own list: items saved with ⌘S and pages they wrote a note on.
  const noted = pages.filter((p) => !!p.annotation?.trim())
  const [view, setView] = useState<View>(saved.length || noted.length ? 'saved' : 'history')
  const q = query.trim().toLowerCase()
  const matches = (...parts: Array<string | undefined>) => parts.join(' ').toLowerCase().includes(q)
  const allModules = data.workspace ? ensureWorkspace(data).modules : []
  // Avoid duplicating cards that are already open on the desk in the legacy History list.
  const openEntryIndexes = new Set(
    allModules
      .filter((m) => m.open && !m.minimized)
      .map((m) => m.entryIndex)
      .filter((i): i is number => i !== undefined),
  )
  const historyPages = allModules.length
    ? pages.filter((p) => !(data.threads[p.ti]?.id === data.active && openEntryIndexes.has(p.index)))
    : pages
  const visible = (view === 'saved' ? noted : historyPages).filter((p) =>
    matches(p.topic, p.title, p.body, p.annotation, p.tool?.title),
  )
  const groups: Array<{ topic: string; items: Page[] }> = []
  for (const page of visible) {
    const existing = groups.find((g) => g.topic === page.topic)
    if (existing) existing.items.push(page)
    else groups.push({ topic: page.topic, items: [page] })
  }
  const rows = quickItems(data)
  const savedRows = saved
    .slice()
    .reverse()
    .map((item) => ({ item, detail: rows.find((r) => r.savedId === item.id)?.detail ?? 'Saved' }))
    .filter(({ item, detail }) => matches(item.name, detail))
  const modules =
    view === 'history' && data.workspace
      ? allModules
          .slice()
          .reverse()
          .filter((m) => matches(m.title, m.kind))
      : []
  const empty = view === 'saved' ? !savedRows.length && !groups.length : !groups.length && !modules.length
  return (
    <Modal title="Notebook" close={close}>
      <div className="notebook">
        <div className="book-bar">
          <div className="book-search">
            <Search />
            <input
              type="search"
              required
              placeholder={view === 'saved' ? 'Find something you saved' : 'Find an idea, module, or example'}
              aria-label="Search notebook"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="book-filter" role="group" aria-label="Notebook view">
            <button type="button" aria-pressed={view === 'saved'} onClick={() => setView('saved')}>
              Saved{saved.length ? ' · ' + saved.length : ''}
            </button>
            <button type="button" aria-pressed={view === 'history'} onClick={() => setView('history')}>
              History
            </button>
          </div>
        </div>
        {busy && <small>Finish or stop the current reply to continue from a drawing.</small>}
        {view === 'saved' && savedRows.length > 0 && (
          <section className="modules-history" aria-label="Saved items">
            {savedRows.map(({ item, detail }) => (
              <SavedRow
                key={item.id}
                item={item}
                detail={detail}
                onOpen={
                  onOpenSaved &&
                  (() => {
                    onOpenSaved(item.id)
                    close()
                  })
                }
                onRename={onRenameSaved && ((name) => onRenameSaved(item.id, name))}
                onRemove={onRemoveSaved && (() => onRemoveSaved(item.id))}
              />
            ))}
          </section>
        )}
        {modules.length > 0 && onOpenModule && (
          <section className="modules-history" aria-label="Workspace modules">
            <h3>Workspace modules</h3>
            {modules.map((mod) => {
              const keep = savedFor(data, mod)
              return (
                <div className="module-history-row" key={mod.id}>
                  <div className="module-history-meta">
                    <strong>
                      <MathText>{mod.title}</MathText>
                    </strong>
                    <small>
                      {mod.kind === 'activity' ? mod.tool.kind : mod.kind} ·{' '}
                      {mod.open && !mod.minimized ? 'Open on desk' : 'Closed'}
                      {keep ? ' · Saved' : ''}
                    </small>
                  </div>
                  <div className="module-history-actions">
                    <button
                      type="button"
                      className="outline"
                      onClick={() => {
                        onOpenModule(mod.id)
                        close()
                      }}
                    >
                      {mod.open && !mod.minimized ? 'Focus' : 'Open'} <ArrowUpRight />
                    </button>
                    {onSaveModule && !keep && mod.kind !== 'document' && (
                      <button
                        type="button"
                        className="icon"
                        aria-label={'Save ' + mod.title}
                        title="Save · ⌘S"
                        onClick={() => onSaveModule(mod.id)}
                      >
                        <BookmarkPlus />
                      </button>
                    )}
                    {onDeleteModule &&
                      (deleting === mod.id ? (
                        <button
                          type="button"
                          className="compact-confirm-remove"
                          onClick={() => {
                            onDeleteModule(mod.id)
                            confirmDelete('')
                          }}
                        >
                          Confirm delete · work and notes are removed
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon"
                          aria-label={'Delete ' + mod.title}
                          title="Delete from history"
                          onClick={() => confirmDelete(mod.id)}
                        >
                          <Trash2 />
                        </button>
                      ))}
                  </div>
                </div>
              )
            })}
          </section>
        )}
        {empty && (
          <p>
            {q
              ? 'Nothing matches.'
              : view === 'saved'
                ? 'Nothing saved yet. Press ⌘S on a card to keep it here and find it with ⌘O.'
                : 'Your first example and explanations will appear here.'}
          </p>
        )}
        {groups.map((group) => (
          <div className="book-topic" key={group.topic}>
            <h3>
              <MathText>{group.topic}</MathText>
            </h3>
            {group.items.map((p) => (
              <Reference
                item={p}
                key={p.ti + ':' + p.index}
                disabled={busy}
                open={() => open(p.ti, p.index)}
                write={(text) => write(p.ti, p.index, text)}
              />
            ))}
          </div>
        ))}
      </div>
    </Modal>
  )
}
