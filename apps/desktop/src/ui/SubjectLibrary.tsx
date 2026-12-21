import { lazy, Suspense, useMemo, useState } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import {
  bankEntryDetail,
  ensureWorkspace,
  notebookPages,
  quickItems,
  savedFor,
  savedItems,
  searchBank,
  verificationWarnings,
} from '../app'
import type { BankEntry, Reference, StoredMaterial, StudioPort, Subject } from '../contracts'
import type { BankActions } from './BankView'
import { FileBadge, folderLabel, formatFileSize } from './FileBadge'
import { MarkdownText, MathText } from './MathText'
import { Reference as ReferencePage, SavedRow, type NotebookPage } from './Notebook'
import { ReaderClips } from './ReaderClips'
import { SurfaceBoundary } from './SurfaceBoundary'
import { useMaterialSearch } from './useMaterialSearch'
import './materials.css'
import './course.css'

const BankView = lazy(() => import('./BankView').then((module) => ({ default: module.BankView })))
const FileViewer = lazy(() => import('./FileViewer').then((module) => ({ default: module.FileViewer })))

export type LibrarySection = 'all' | 'files' | 'notes' | 'bank' | 'saved' | 'history'
export type LibraryChange = { id: string; label: string; undo?: () => void }

const sections: readonly [LibrarySection, string][] = [
  ['all', 'All'],
  ['files', 'Files'],
  ['notes', 'Notes'],
  ['bank', 'Bank'],
  ['saved', 'Saved'],
  ['history', 'History'],
]

type Props = {
  port: StudioPort
  data: Subject
  busy: boolean
  section: LibrarySection
  onSection: (section: LibrarySection) => void
  changes: LibraryChange[]
  onUndoChange: (id: string) => void
  bank?: BankActions
  onRevealBankEntry: (entry: BankEntry) => void
  onReadBankEntry?: (entry: BankEntry) => void
  onOpenSaved: (id: string) => void
  onRenameSaved: (id: string, name: string) => void
  onRemoveSaved: (id: string) => void
  onOpenModule: (id: string) => void
  onDeleteModule: (id: string) => void
  onSaveModule: (id: string) => void
  onOpenPage: (ti: number, i: number) => void
  onReviewPage?: (ti: number, i: number) => void
  onWriteAnnotation: (ti: number, i: number, value: string) => void
  onOpenDocument?: (file: StoredMaterial) => void
  onAsk?: (text: string) => void
  onEdit?: (next: Subject) => void
  materials?: (reference: Reference | null) => void
  viewingFile?: StoredMaterial
  onViewFile?: (file?: StoredMaterial) => void
}

export function SubjectLibrary({
  port,
  data,
  busy,
  section,
  onSection,
  changes,
  onUndoChange,
  bank,
  onRevealBankEntry,
  onReadBankEntry,
  onOpenSaved,
  onRenameSaved,
  onRemoveSaved,
  onOpenModule,
  onDeleteModule,
  onSaveModule,
  onOpenPage,
  onReviewPage,
  onWriteAnnotation,
  onOpenDocument,
  onAsk,
  onEdit,
  materials,
  viewingFile,
  onViewFile,
}: Props) {
  const [query, search] = useState('')
  const [localFile, setLocalFile] = useState<{ file: StoredMaterial; page: number }>()
  const [managingBank, showBankManager] = useState(false)
  const [expandedBank, setExpandedBank] = useState<ReadonlySet<string>>(() => new Set())
  const [deleting, confirmDelete] = useState('')
  const activeFile = viewingFile
    ? { file: viewingFile, page: 0 }
    : localFile
  const clearActiveFile = () => {
    setLocalFile(undefined)
    onViewFile?.(undefined)
  }
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (...parts: Array<string | undefined>) => {
    if (!terms.length) return true
    const text = parts.join(' ').toLowerCase()
    return terms.every((term) => text.includes(term))
  }
  const pages = notebookPages(data)
  const saved = savedItems(data)
  const allModules = data.workspace ? ensureWorkspace(data).modules : []
  const openEntryIndexes = new Set(
    allModules
      .filter((m) => m.open && !m.minimized)
      .map((m) => m.entryIndex)
      .filter((i): i is number => i !== undefined),
  )
  const historyPages = allModules.length
    ? pages.filter((p) => !(data.threads[p.ti]?.id === data.active && openEntryIndexes.has(p.index)))
    : pages
  const searchResult = useMaterialSearch(port, data.id, data.sources, query)
  const files = searchResult.files
  const rows = quickItems(data)
  const savedRows = saved
    .slice()
    .reverse()
    .map((item) => ({ item, detail: rows.find((r) => r.savedId === item.id)?.detail ?? 'Saved' }))
    .filter(({ item, detail }) => matches(item.name, detail))
  const historyGroups: Array<{ topic: string; items: NotebookPage[] }> = []
  for (const page of historyPages.filter((p) =>
    matches(p.topic, p.title, p.body, p.annotation, p.tool?.title),
  )) {
    const existing = historyGroups.find((g) => g.topic === page.topic)
    if (existing) existing.items.push(page as NotebookPage)
    else historyGroups.push({ topic: page.topic, items: [page as NotebookPage] })
  }
  const modules = allModules
    .slice()
    .reverse()
    .filter((m) => matches(m.title, m.kind))
  const visibleChanges = changes.filter((change) => matches(change.label))
  const bankEntries = useMemo(
    () => searchBank(data.bank ?? [], query, { subject: data }).map((match) => match.entry),
    [data, query],
  )
  const orderedBank = useMemo(() => {
    if (query.trim()) return bankEntries
    return bankEntries
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => b.entry.createdAt - a.entry.createdAt || b.index - a.index)
      .map(({ entry }) => entry)
  }, [bankEntries, query])
  const shownBank = orderedBank.slice(0, 200)
  const toggleBankEntry = (entry: BankEntry) => {
    const opening = !expandedBank.has(entry.id)
    setExpandedBank((current) => {
      const next = new Set(current)
      if (next.has(entry.id)) next.delete(entry.id)
      else next.add(entry.id)
      return next
    })
    if (opening && entry.status === 'confirmed') onReadBankEntry?.(entry)
  }

  if (activeFile) {
    return (
      <section className="study-view course-view viewer-view" aria-label="Library file">
        <SurfaceBoundary close={clearActiveFile}>
          <Suspense fallback={<p className="viewer-loading" role="status">Opening file…</p>}>
            <FileViewer
              subjectId={data.id}
              port={port}
              file={activeFile.file}
              initialPage={Math.max(0, activeFile.page)}
              backLabel="Library"
              close={clearActiveFile}
              ask={(q) => {
                clearActiveFile()
                onAsk?.(q)
              }}
              {...(onEdit
                ? {
                    reader: {
                      data,
                      edit: onEdit,
                      onAsk: (text: string) => {
                        clearActiveFile()
                        onAsk?.(text)
                      },
                    },
                  }
                : {})}
            />
          </Suspense>
        </SurfaceBoundary>
        {onOpenDocument && (
          <div style={{ padding: '8px 16px' }}>
            <button
              className="primary"
              onClick={() => {
                onOpenDocument(activeFile.file)
                clearActiveFile()
              }}
            >
              Open on workspace
            </button>
          </div>
        )}
      </section>
    )
  }

  const filesSection = (
    <section className="library-section" aria-label="Files">
      <div className="path-title">
        <h2>Files</h2>
        <span>{data.sources.length} {data.sources.length === 1 ? 'file' : 'files'} · uploads to read here</span>
      </div>
      {searchResult.status && <small role="status">{searchResult.status}</small>}
      {files.length ? (
        <div className="artifact-compact-list">
          {files.map((f) => (
            <button
              key={f.id}
              className="artifact-row compact"
              title={f.disk ? f.name + ' · ' + f.disk.path : f.name}
              onClick={() => {
                const page = searchResult.hits?.get(f.id) ?? 0
                if (f.disk && port.folder?.readFile) setLocalFile({ file: f, page })
                else materials?.({ id: f.id, page })
              }}
            >
              <FileBadge name={f.name} compact />
              <span className="artifact-row-text">
                <span className="artifact-row-name">{f.name}</span>
                <small>
                  {f.disk ? formatFileSize(f.disk.size) + ' · ' + folderLabel(f.disk.path) : 'Saved text'}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      ) : (
        <p className="library-empty">
          {query.trim() ? 'No matching files.' : 'No uploads here yet. Use the file badge in the chat bar to open your subject folder.'}
        </p>
      )}
    </section>
  )

  const savedSection = (
    <section className="library-section" aria-label="Saved">
      <div className="path-title">
        <h2>Saved</h2>
        <span>⌘S keeps a card here · open it to practise again</span>
      </div>
      {busy && <small>Finish or stop the current reply to continue from a drawing.</small>}
      {savedRows.length > 0 && (
        <section className="modules-history" aria-label="Saved items">
          {savedRows.map(({ item, detail }) => (
            <SavedRow
              key={item.id}
              item={item}
              detail={detail}
              onOpen={() => onOpenSaved(item.id)}
              onRename={(name) => onRenameSaved(item.id, name)}
              onRemove={() => onRemoveSaved(item.id)}
            />
          ))}
        </section>
      )}
      {!savedRows.length && (
        <p className="library-empty">
          {query.trim()
            ? 'Nothing saved matches.'
            : 'Nothing saved yet. Press ⌘S on a card to keep it here and find it with ⌘O.'}
        </p>
      )}
    </section>
  )

  const notesSection = onEdit ? (
    <ReaderClips data={data} edit={onEdit} lessons={{ open: onOpenPage, write: onWriteAnnotation }} query={query} />
  ) : null

  const historySection = (
    <section className="library-section library-history" aria-label="History">
      <div className="path-title">
        <h2>History</h2>
        <span>Closed cards and changes · Undo</span>
      </div>
      <p className="library-note">Everything you closed, removed or changed. Undo works until you close this subject.</p>
      {visibleChanges.length > 0 && (
        <section className="modules-history library-changes" aria-label="Recent changes">
          {visibleChanges
            .slice()
            .reverse()
            .map((change) => (
              <div className="module-history-row saved-row" key={change.id}>
                <div className="module-history-meta">
                  <strong>{change.label}</strong>
                </div>
                <div className="module-history-actions">
                  {change.undo && (
                    <button type="button" className="outline" onClick={() => onUndoChange(change.id)}>
                      Undo
                    </button>
                  )}
                </div>
              </div>
            ))}
        </section>
      )}
      {modules.length > 0 && (
        <section className="modules-history" aria-label="Workspace modules">
          <h3>Cards</h3>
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
                  <button type="button" className="outline" onClick={() => onOpenModule(mod.id)}>
                    {mod.open && !mod.minimized ? 'Focus' : 'Open'}
                  </button>
                  {!keep && mod.kind !== 'document' && (
                    <button
                      type="button"
                      className="outline"
                      aria-label={'Save ' + mod.title}
                      title="Save · ⌘S"
                      onClick={() => onSaveModule(mod.id)}
                    >
                      Save
                    </button>
                  )}
                  {deleting === mod.id ? (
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
                      className="outline"
                      aria-label={'Delete ' + mod.title}
                      onClick={() => confirmDelete(mod.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </section>
      )}
      {historyGroups.map((group) => (
        <div className="book-topic" key={group.topic}>
          <h3>
            <MathText>{group.topic}</MathText>
          </h3>
          {group.items.map((p) => (
            <ReferencePage
              item={p}
              key={p.ti + ':' + p.index}
              disabled={busy}
              open={() => onOpenPage(p.ti, p.index)}
              write={(text) => onWriteAnnotation(p.ti, p.index, text)}
              onReview={
                onReviewPage && p.tool
                  ? () => onReviewPage(p.ti, p.index)
                  : undefined
              }
            />
          ))}
        </div>
      ))}
      {!visibleChanges.length && !modules.length && !historyGroups.length && (
        <p className="library-empty">
          {query.trim()
            ? 'Nothing in History matches.'
            : 'Your closed cards and earlier explanations will appear here.'}
        </p>
      )}
    </section>
  )

  const bankSection = (
    <section className="library-section" aria-label="Bank">
      <div className="path-title">
        <h2>Bank</h2>
        <span>{data.bank?.length ? data.bank.length + (data.bank.length === 1 ? ' entry' : ' entries') : ''}</span>
      </div>
      {!(managingBank && section === 'bank' && bank) && orderedBank.length > shownBank.length && (
        <p className="library-note" role="status">
          Showing {shownBank.length} of {orderedBank.length}. Search to find the rest.
        </p>
      )}
      {managingBank && section === 'bank' && bank ? null : shownBank.length > 0 ? (
        <div className="artifact-compact-list">
          {shownBank.map((entry) => {
            const open = expandedBank.has(entry.id)
            const detailId = 'library-bank-detail-' + entry.id
            const warnings = open ? verificationWarnings(entry) : []
            return (
              <article key={entry.id} className="library-bank-row" data-bank-entry-id={entry.id}>
                <button
                  type="button"
                  className="artifact-row compact"
                  aria-expanded={open}
                  aria-controls={detailId}
                  aria-label={'Open ' + entry.title + ' in Library' + (entry.status !== 'confirmed' ? ' · Suggested' : '')}
                  onClick={() => toggleBankEntry(entry)}
                >
                  <span className="artifact-row-text">
                    <span className="artifact-row-name">
                      <MathText>{entry.title}</MathText>
                    </span>
                    <small>
                      {bankEntryDetail(entry)}
                      {entry.status === 'unverified' ? ' · Suggested' : ''}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
                {open && (
                  <div id={detailId} className="library-bank-detail">
                    <MarkdownText bareMath>{entry.body}</MarkdownText>
                    {!!entry.symbols?.length && (
                      <div className="library-bank-symbols">
                        {entry.symbols.map((symbol, index) => (
                          <p key={index}>
                            <strong>
                              <MathText bareMath>{symbol.symbol}</MathText>
                            </strong>
                            <span className="visually-hidden">: </span>{' '}
                            <MathText bareMath>{symbol.meaning}</MathText>
                          </p>
                        ))}
                      </div>
                    )}
                    {entry.appliesWhen && (
                      <p>
                        <strong>Applies when</strong>{' '}
                        <MathText bareMath>{entry.appliesWhen}</MathText>
                      </p>
                    )}
                    {entry.mistake && (
                      <p>
                        <strong>My note</strong>{' '}
                        <MathText bareMath>{entry.mistake}</MathText>
                      </p>
                    )}
                    {!!warnings.length && (
                      <div className="library-bank-warnings" role="note">
                        {warnings.map((warning) => (
                          <p key={warning.kind}>{warning.message}</p>
                        ))}
                      </div>
                    )}
                    <div className="library-bank-actions">
                      <button type="button" className="outline" onClick={() => onRevealBankEntry(entry)}>
                        Open on desk
                      </button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <p className="library-empty">
          {query.trim()
            ? 'No bank entries match.'
            : 'Nothing in your bank yet. Add a formula or table from a Beat with Add to bank.'}
        </p>
      )}
      {section === 'bank' && bank && (
        <>
          <div className="library-bank-manage-actions">
            <button
              type="button"
              className="outline"
              aria-expanded={managingBank}
              onClick={() => showBankManager(!managingBank)}
            >
              {managingBank ? 'Done managing' : 'Manage entries'}
            </button>
          </div>
          {managingBank && (
            <SurfaceBoundary close={() => showBankManager(false)}>
              <Suspense fallback={<p className="viewer-loading" role="status">Opening bank…</p>}>
                <BankView {...bank} subject={data} query={query} onQuery={search} />
              </Suspense>
            </SurfaceBoundary>
          )}
        </>
      )}
    </section>
  )

  return (
    <section className="study-view course-view subject-library" aria-label="Library">
      <div className="pane-head">
        <h1>Library</h1>
        <small>{data.name}</small>
      </div>
      <div className="course-body">
        <div className="library-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="Search library"
            placeholder="Search files, notes, bank, saved cards and history"
            maxLength={300}
            value={query}
            onChange={(event) => search(event.target.value)}
          />
        </div>
        <div className="library-nav">
          <div className="tabs" role="group" aria-label="Library sections">
            {sections.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={section === id}
                onClick={() => onSection(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {section === 'all' || section === 'files' ? filesSection : null}
        {section === 'all' || section === 'notes' ? notesSection : null}
        {section === 'all' || section === 'bank' ? bankSection : null}
        {section === 'all' || section === 'saved' ? savedSection : null}
        {section === 'all' || section === 'history' ? historySection : null}
      </div>
    </section>
  )
}
