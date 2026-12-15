import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CloudUpload, Sparkles, ChevronRight, FileText, Files, Network, NotepadText, Search, SquareStack, Waypoints, X } from 'lucide-react'
import { coursePath, exampleOrder, findArtifacts, kinds, libraryEntries, studyExamples, type Entry, type Kind } from '../app'
import { artifactSchema, type Draft, type ActivityId } from '../contracts'
import { dateLabel, type Creation, type LibraryActions } from './courseNavigation'
import { DiagramFigure } from './ArtifactFigures'
import { Replay } from './Replay'
import { TeacherHelp } from './TeacherHelp'
import { SurfaceBoundary } from './SurfaceBoundary'
import './materials.css'

const loadPdfReader = () => import('./PdfReader').then((module) => ({ default: module.PdfReader }))

const icons = { simulation: Waypoints, note: NotepadText, flashcard: SquareStack, diagram: Network, pdf: FileText }

export function ArtifactComposer({ request, save, close }: Pick<LibraryActions, 'save'> & { request: Creation; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState(request.kind)
  const [title, setTitle] = useState(request.prefill?.title ?? '')
  const [body, setBody] = useState(request.prefill?.body ?? '')
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [activity, setActivity] = useState(request.activity)
  const uploading = request.upload || kind === 'pdf'
  const [edited, setEdited] = useState(false)
  const guide = studyExamples[activity]
  function choose(value: Kind) {
    setEdited(false)
    setKind(value)
    setTitle(value === 'flashcard' ? guide.cards[0][0] : guide.title)
    setBody(value === 'diagram' ? guide.steps.join('\n') : value === 'flashcard' ? guide.cards[0][1] : guide.note)
    setError('')
  }
  useLayoutEffect(() => {
    const trigger = document.activeElement
    if (request.kind && !request.prefill) choose(request.kind)
    const element = dialog.current!
    if (element.showModal) element.showModal()
    else element.open = true
    return () => {
      element.close?.()
      if (trigger instanceof HTMLElement) trigger.focus()
    }
  }, [request])
  const overflow = title.length > 160 ? 'Shorten the ' + (kind === 'flashcard' ? 'question' : 'title') + ' to 160 characters.'
    : body.length > 16000 ? 'Shorten the content to 16,000 characters.' : ''
  async function submit() {
    if (busy || overflow || (uploading ? !file : !kind)) return
    setBusy(true)
    setError('')
    try {
      const base = { id: crypto.randomUUID(), version: 1, activityId: activity, at: Date.now(),
        origin: uploading ? 'upload' : edited ? 'learner' : 'teacher' }
      let data: unknown
      let pdf: string | undefined
      if (uploading && file) {
        if (/\.pdf$/i.test(file.name)) {
          const { importPdf } = await import('./PdfReader')
          pdf = await importPdf(file)
          data = { ...base, kind: 'pdf', title }
        } else if (/\.(md|txt)$/i.test(file.name) && file.size <= 64000) {
          const text = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result))
            reader.onerror = reject
            reader.readAsText(file)
          })
          if (text.includes('\0')) throw Error()
          data = { ...base, kind: 'note', body: text, title }
        } else throw Error()
      } else if (kind === 'simulation') {
        data = { ...base, order: exampleOrder(activity), buffered: false }
      } else {
        if (kind === 'diagram' && body.split('\n').filter(line => line.trim()).length < 2) {
          setError('Enter at least two steps on separate lines.')
          return
        }
        data = { ...base, kind, title, body }
      }
      const result = artifactSchema.safeParse(data)
      if (!result.success) {
        setError(uploading ? 'Check the title and choose a nonempty file within the size limit.' : 'Fill in the title and content before saving.')
        return
      }
      if (dialog.current) {
        save(result.data, pdf)
        request.onAdded?.()
      }
    } catch {
      setError('Couldn’t upload this file. Choose an unlocked PDF, Markdown or plain text file within the size limit.')
    } finally {
      setBusy(false)
    }
  }
  return <dialog ref={dialog} className="create-artifact" aria-labelledby="create-title"
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <div className="replay-head">
      <h2 id="create-title">{uploading ? 'Upload to topic' : kind ? 'Create ' + kinds[kind].toLowerCase() : 'Create artifact'}</h2>
      <button className="icon" aria-label="Close creator" disabled={busy} onClick={close}><X /></button>
    </div>
    {request.chooseTopic ? <label>Topic<select value={activity} disabled={busy} onChange={event => {
      const next = coursePath.find(topic => topic.exercise.id === event.target.value)
      if (next) setActivity(next.exercise.id)
    }}>{coursePath.map(item => <option key={item.id} value={item.exercise.id}>{item.title}</option>)}</select></label>
    : <small>{coursePath.find(topic => topic.exercise.id === activity)?.title}</small>}
    {!kind && !uploading ? <div className="kind-picker">{(Object.keys(kinds) as Kind[]).filter(value => value !== 'pdf').map(value => {
      const Icon = icons[value]
      return <button key={value} onClick={() => choose(value)}><Icon />{kinds[value]}<ChevronRight /></button>
    })}</div> : <form onSubmit={event => { event.preventDefault(); void submit() }}>
      {uploading && <label>Choose file<input disabled={busy} aria-required="true" type="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
        onChange={event => {
          const selected = event.target.files?.[0]
          setFile(selected)
          setTitle(selected?.name.slice(0, 160) ?? '')
          setError('')
        }} /><small>PDF up to 12 MB · Markdown or text up to 16,000 characters</small></label>}
      {kind === 'simulation' ? <p>Build an editable {activity === 'first-trace' ? 'worker timeline' : 'export order'}. Move events and step through the result. This counts as guided practice for this exercise.</p> :
        <label>{kind === 'flashcard' ? 'Question' : 'Title'}
          {request.prefill ? <textarea required rows={2} value={title} disabled={busy}
            onChange={event => { setTitle(event.target.value); setEdited(true) }} /> :
          <input required maxLength={160} value={title} disabled={busy} onChange={event => { setTitle(event.target.value); setEdited(true) }} />}
        </label>}
      {!uploading && kind !== 'simulation' && <label>
        {kind === 'flashcard' ? 'Answer' : kind === 'diagram' ? 'Steps, one per line' : 'Note text'}
        <textarea required maxLength={16000} rows={5} value={body} onChange={event => { setBody(event.target.value); setEdited(true) }} />
      </label>}
      {(overflow || error) && <p role="alert">{overflow || error}</p>}
      <div className="actions">
        {uploading || request.prefill ? <button type="button" disabled={busy} onClick={close}>Cancel</button> : <button type="button" disabled={busy} onClick={() => { setKind(undefined); setFile(undefined) }}>Change type</button>}
        <button className="primary" disabled={busy || !!overflow || (uploading && !file)}>{busy ? 'Saving…' : 'Save artifact'}</button>
      </div>
    </form>}
  </dialog>
}

export function ArtifactRows({ items, open, library }: {
  items: Entry[]; open(entry: Entry, trigger: HTMLButtonElement): void; library?: boolean
}) {
  return <div className="artifact-rows">{items.map(item => {
    const Icon = icons[item.kind]
    return <button key={item.artifact.id} className="library-row" aria-label={'Open artifact: ' + item.name}
      onClick={event => open(item, event.currentTarget)}>
      <span className={'file-symbol ' + item.kind}><Icon /></span>
      <span className="file-name">{item.name}<small>{kinds[item.kind]}{item.origin === 'teacher' ? ' · Generated by teacher' : item.origin === 'learner' ? ' · You' : ' · Uploaded'}{library && ' · ' + item.topic.title}</small></span>
      <small>{dateLabel(item.artifact.at)}</small><ChevronRight />
    </button>
  })}</div>
}

export function ArtifactDetail({ entry, close, save, store }: Pick<LibraryActions, 'save' | 'store'> & { entry: Entry; close(): void }) {
  const [revealed, setRevealed] = useState(false)
  const [pdfAttempt, retryPdf] = useState(0)
  const PdfReader = useMemo(() => lazy(loadPdfReader), [pdfAttempt])
  const { artifact, name } = entry
  if ('order' in artifact) return <Replay source={{ ...artifact, name }} save={save} close={close} />
  return <section className="artifact-detail" onKeyDown={event => { if (event.key === 'Escape') close() }}>
    <div className="replay-head"><h2>{name}</h2>
      <button autoFocus className="icon" aria-label="Close artifact" onClick={close}><X /></button>
    </div>
    <small>{entry.topic.title} · {kinds[entry.kind]}</small>
    {artifact.kind === 'pdf' ? (
      <SurfaceBoundary retry={() => retryPdf((attempt) => attempt + 1)} close={close}>
        <Suspense fallback={<p className="viewer-loading" role="status">Opening PDF…</p>}>
          <PdfReader store={store} id={artifact.id} />
        </Suspense>
      </SurfaceBoundary>
    )
      : artifact.kind === 'diagram' ? <DiagramFigure id={artifact.id} title={name} body={artifact.body} />
      : <>
        {(artifact.kind === 'note' || revealed) && <p className="note-body">{artifact.body}</p>}
        {artifact.kind === 'flashcard' && <button className="outline flip" onClick={() => setRevealed(!revealed)}>
          {revealed ? 'Hide answer' : 'Show answer'}
        </button>}
      </>}
    <TeacherHelp activity={artifact.activityId} artifact={artifact} />
  </section>
}

export function useArtifactSelection() {
  const [selected, select] = useState<Entry>()
  const button = useRef<HTMLButtonElement>(null)
  function open(entry: Entry, trigger: HTMLButtonElement) {
    button.current = trigger
    select(entry)
  }
  useLayoutEffect(() => {
    if (!selected) button.current?.focus()
  }, [selected])
  return { selected, open, close: () => select(undefined) }
}

export function Library({ draft, save, store, create, topics }: LibraryActions & { draft: Draft; topics(): void }) {
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('')
  const [activity, setActivity] = useState('')
  const [sort, setSort] = useState('newest')
  const { selected, open, close } = useArtifactSelection()
  const all = libraryEntries(draft)
  const uploads = all.filter(item => item.origin === 'upload')
  const created = all.filter(item => item.origin !== 'upload')
  const [uploaded, setUploaded] = useState(!created.length && !!uploads.length)
  const section = uploaded ? uploads : created
  const items = findArtifacts(section, search, kind, activity, sort)
  function changeSection(value: boolean) {
    setUploaded(value)
    if (value !== uploaded && kind !== 'note') setKind('')
  }
  return <main className="study-view course-view">
    <div className="pane-head"><h1>Artifacts</h1><small>Operating Systems</small></div>
    <div className="course-body">
      {selected && <ArtifactDetail entry={selected} close={close} save={save} store={store} />}
      <div hidden={!!selected}>
        <div className="library-nav">
          <div role="group" aria-label="Artifact source">
            <button aria-pressed={!uploaded} onClick={() => changeSection(false)}><Sparkles />Created in Prentis <small>{created.length}</small></button>
            <button aria-pressed={uploaded} onClick={() => changeSection(true)}><CloudUpload />Uploads <small>{uploads.length}</small></button>
          </div>
          <button className="outline" onClick={() => create({
            activity: coursePath.find(item => item.exercise.id === activity)?.exercise.id ?? 'first-trace',
            upload: true, chooseTopic: true,
            onAdded() {
              setUploaded(true)
              setActivity('')
              setKind('')
              setSearch('')
            },
          })}><CloudUpload />Upload</button>
        </div>
        <div className="library-tools">
          <label><Search /><input type="search" aria-label="Search artifacts" placeholder="Search artifacts" value={search}
            onChange={event => setSearch(event.target.value)} /></label>
          <select aria-label="Filter by topic" value={activity} onChange={event => setActivity(event.target.value)}>
            <option value="">All topics</option>
            {coursePath.map(topic => <option key={topic.id} value={topic.exercise.id}>{topic.title}</option>)}
          </select>
          <select aria-label="Filter by type" value={kind} onChange={event => setKind(event.target.value)}>
            <option value="">All types</option>
            {Object.entries(kinds).filter(([value]) => uploaded ? ['pdf', 'note'].includes(value) : value !== 'pdf').map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Sort artifacts" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
            <option value="name">Name A–Z</option><option value="type">Type</option>
          </select>
        </div>
        {items.length ? <ArtifactRows items={items} open={open} library /> :
          <div className="empty-library"><Files />
            {section.length ? <><h2>No matching artifacts</h2>
              <button className="outline" onClick={() => { setSearch(''); setKind(''); setActivity('') }}>Clear filters</button></>
              : uploaded ? <><h2>No uploads yet</h2><p>Add a PDF, Markdown or text file to a topic.</p></>
              : <><h2>No created artifacts yet</h2><p>Make a note, flashcard, diagram or simulation in Learn or Topics.</p>
                <button className="primary" onClick={topics}>Browse topics</button></>}
          </div>}
      </div>
    </div>
  </main>
}
