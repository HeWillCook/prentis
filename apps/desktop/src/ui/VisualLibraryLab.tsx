import { useEffect, useRef, useState } from 'react'
import {
  addModule,
  createReferenceModule,
  learnerNotesForTeacher,
  localEntry,
  newSubject,
  openSaved,
  removeBankEntry,
  removeSaved,
  renameSaved,
  saveModule,
  savedFor,
  suggestSavedName,
} from '../app'
import { parseSubjectForLoad, type StudioPort, type Subject } from '../contracts'
import { SubjectLibrary, type LibraryChange, type LibrarySection } from './SubjectLibrary'
import { SubjectTabs, type Page } from './SubjectViews'
import { useSubject } from './useSubject'
import { exampleBank } from './exampleBank'
import type { ExampleLab as VisualCheckLab } from './exampleLab'
import { BankModule } from './BankModule'
import { useBankState } from './useBankState'
import { CommandPalette, SaveDialog } from './CommandPalette'
import { localDay } from './clock'
import { isMac } from './platform'
import { ReferenceView } from './ReferenceView'
import { SubjectExport } from './SubjectExport'

const noop = () => {}
const unavailable = async (): Promise<never> => { throw Error('Offline example') }
const port: StudioPort = {
  list: async () => [], load: unavailable, save: unavailable, setup: unavailable,
  teach: unavailable, preview: unavailable, cancel: async () => {},
  findMaterials: async () => [], readMaterial: async () => [],
}
function sample(): Subject {
  return { ...newSubject('example', 'Statistics'), bank: exampleBank }
}

// Invented notes: two highlights from a file (one with a note) and a note on a lesson.
function notesSample(): Subject {
  const base = newSubject('example', 'Statistics')
  const lesson = {
    ...localEntry({ kind: 'cards', title: 'Standard error recall', cards: [{ ask: 'What shrinks the standard error?', why: 'A larger sample.' }] }),
    topicId: 'Spread',
    annotation: 'Halving the error needs four times the data. Ask about this in office hours.',
  }
  return {
    ...base,
    topics: ['Sampling', 'Spread'],
    sources: [{ id: 'notes-src', name: 'Sampling notes.md', count: 3, gaps: 0 }],
    threads: [{ ...base.threads[0]!, entries: [lesson], current: 0 }],
    clips: [
      { id: 'notes-a', sourceId: 'notes-src', page: 1, text: 'The sample mean adds the observations and divides by how many there are.', kind: 'highlight', createdAt: 1, topic: 'Sampling' },
      { id: 'notes-b', sourceId: 'notes-src', page: 2, text: 'Quadrupling the sample size halves the standard error.', kind: 'highlight', createdAt: 2, topic: 'Spread', note: 'Square-root law.' },
    ],
  }
}

// An invented subject with something in every export file: kept bank entries, notes, a plan
// with a next step, and a slip to watch for.
function exportSample(): Subject {
  const notes = notesSample()
  return {
    ...notes,
    bank: exampleBank,
    goal: 'Pass the final',
    contract: { exam: { date: '2026-12-20' } },
    journey: {
      steps: [
        { id: 'x1', topic: 'Sampling', task: 'Standard error drills', minutes: 20 },
        { id: 'x2', topic: 'Spread', task: 'Square-root law problems', minutes: 25 },
      ],
      next: 'x2',
      reason: 'The square-root law builds on the standard error.',
      accepted: 1,
      archived: [],
    },
    struggles: [{ id: 'xs', text: 'Mixing up the standard deviation and the standard error', topicId: 'x1', evidence: ['xe'], status: 'active' }],
  }
}

function ExportExample() {
  const [cancel, setCancel] = useState(false)
  const [data] = useState(exportSample)
  const simulated = {
    ...port,
    exportSubject: (folder: string) =>
      new Promise<string | null>((resolve) => setTimeout(() => resolve(cancel ? null : '~/Documents/Notes/' + folder), 400)),
  } as StudioPort
  return <>
    <label><input type="checkbox" checked={cancel} onChange={event => setCancel(event.target.checked)} /> Simulate cancelling the folder picker</label>
    <SubjectExport data={data} port={simulated} close={noop} />
  </>
}

const startCue = 'Choose Save Sampling notes, name it, then find it in Saved.'

// A disposable card and Saved library wired to the real save, rename and remove functions.
function SaveCardExample() {
  const [initial] = useState(() => {
    const card = createReferenceModule('sampling-notes', {
      title: 'Sampling notes',
      sections: [{ body: 'The sample mean adds the observations and divides by how many there are.' }],
    }, 1)
    return { card, data: addModule(newSubject('example', 'Statistics'), card) }
  })
  const { card } = initial
  const [data, edit] = useState(initial.data)
  const [section, select] = useState<LibrarySection>('saved')
  const [dialog, nameCard] = useState(false)
  const [cue, say] = useState(startCue)

  function saveCard(name: string) {
    const result = saveModule(data, card.id, Date.now(), name, localDay())
    if (result.status === 'saved') {
      edit(result.data)
      say(`Saved “${result.item.name}”. Rename it in Saved, or choose Reset example to start over.`)
    } else if (result.status === 'exists') {
      say(`Already saved as “${result.item.name}”. Rename it in Saved.`)
    } else if (result.status === 'full') {
      say('Saved list is full. Remove one in Library → Saved to save another.')
    } else {
      say('Choose a non-empty name to save this card.')
    }
  }

  return <>
    <p role="status">{cue}</p>
    <section aria-label="Example card">
      <h3>{card.title}</h3>
      {card.kind === 'reference' && <ReferenceView sections={card.sections} notes={[]} />}
      <button type="button" onClick={() => {
        const existing = savedFor(data, card)
        if (existing) say(`Already saved as “${existing.name}”. Rename it in Saved.`)
        else nameCard(true)
      }}>Save {card.title}</button>
    </section>
    {dialog && <SaveDialog
      title="Save to Library"
      suggested={suggestSavedName(data, card, localDay())}
      close={() => nameCard(false)}
      save={saveCard}
    />}
    <SubjectLibrary
      port={port}
      data={data}
      section={section}
      onSection={select}
      busy={false}
      changes={[]}
      onUndoChange={noop}
      onRevealBankEntry={noop}
      onOpenSaved={(id) => {
        const opened = openSaved(data, id, Date.now())
        const item = data.saved?.find((saved) => saved.id === id)
        if (!opened || !item) return
        edit(opened.data)
        say(`Opened a practice copy of “${item.name}”. Choose Reset example to start over.`)
      }}
      onRenameSaved={(id, name) => {
        const next = renameSaved(data, id, name)
        const item = next.saved?.find((saved) => saved.id === id)
        edit(next)
        if (item) say(`Renamed to “${item.name}”. Choose Reset example to start over.`)
      }}
      onRemoveSaved={(id) => {
        const item = data.saved?.find((saved) => saved.id === id)
        edit(removeSaved(data, id))
        if (item) say(`Removed “${item.name}”. Choose Reset example to start over.`)
      }}
      onOpenModule={noop}
      onDeleteModule={noop}
      onSaveModule={noop}
      onOpenPage={noop}
      onWriteAnnotation={noop}
    />
  </>
}

function Saving({mode}: {mode: string}) {
  const [initial] = useState(() => ({data: sample(), revision: 1}))
  const [saves] = useState(() => new Map())
  const blocked = useRef(true)
  const [saved, setSaved] = useState('')
  const [copy, setCopy] = useState(false)
  const {data, edit, flush, status} = useSubject(initial, {...port, save: async (next, revision) => {
    if (blocked.current) throw Error('Simulated write failure')
    setSaved(next.goal)
    return revision + 1
  }}, saves)
  if (mode === 'corrupt') return <>
    <button onClick={() => {
      const recovered = parseSubjectForLoad({...sample(), sitting: {status:'invalid'}, discrimination: 'invalid'})
      setSaved(recovered.data.name + (recovered.quarantined ? ' opened · damaged sitting set aside' : ' opened'))
    }}>Load damaged example</button>
    <output>{saved}</output>
  </>
  if (mode === 'uploads') return <>
    <button onClick={() => {setCopy(!copy); setSaved(copy ? 'Check sync' : 'Copying…')}}>{copy ? 'Finish copy' : 'Start copy'}</button>
    <button disabled={copy} onClick={() => setSaved('Folder closed')}>Close folder</button>
    <output>{saved}</output>
  </>
  if (mode === 'dialog') return <SaveCardExample />
  if (mode === 'export') return <ExportExample />
  return <>
    <label>{mode === 'profile' ? 'Sample profile note' : 'Draft'} <input value={data.goal}
      onChange={event => edit({goal:event.target.value})} /></label>
    <button onClick={() => {blocked.current = true; edit({goal:data.goal || 'First draft'}); void flush()}}>Fail next save</button>
    <button onClick={() => {blocked.current = false; void flush()}}>Retry save</button>
    <output>{status} · Last write · {saved || 'None'}</output>
  </>
}

const quickOpenCue = '⌘O'

// A disposable Quick Open lab over the same synthetic subject as the example Bank.
// The real quickItems and searchWithPage results stay inside the lab, even on ⌘O.
function QuickOpenExample({data, cue, openEntry}: {
  data: Subject
  cue: string
  openEntry: (entryId: string) => void
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const chord = (event.metaKey || (!isMac() && event.ctrlKey)) && !event.altKey && !event.shiftKey && !event.isComposing
      if (!chord || event.key.toLowerCase() !== 'o') return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      setOpen(true)
    }
    window.addEventListener('keydown', keys, true)
    return () => window.removeEventListener('keydown', keys, true)
  }, [])
  return <section aria-label="Quick Open example">
    <p role="status">{cue}</p>
    <button type="button" onClick={() => setOpen(true)}>Quick Open</button>
    {open && <CommandPalette
      data={data}
      scope="open"
      unavailable={() => undefined}
      close={() => setOpen(false)}
      run={noop}
      pick={item => { if (item.kind === 'bank' && item.entryId) openEntry(item.entryId) }}
      lookup={entry => openEntry(entry.id)}
    />}
  </section>
}

function Library({mode}: {mode:string}) {
  const [section, select] = useState<LibrarySection>(mode === 'history' ? 'history' : mode === 'bank' || mode === 'manage' ? 'bank' : mode === 'notes' || mode === 'teacher' ? 'notes' : 'all')
  const [draft, type] = useState('')
  const [desk, show] = useState(mode === 'continue')
  const [entry, reveal] = useState('')
  const [nonce, bump] = useState(0)
  const [cue, say] = useState(mode === 'quick-open' ? quickOpenCue : '')
  const [initial] = useState(() => {
    const original = mode === 'notes' || mode === 'teacher' ? notesSample() : sample()
    if (mode === 'bank') original.bank = original.bank?.filter(item => ['vc-dup-ci', 'vc-working-ci'].includes(item.id))
    const removals = []
    let data = original
    if (mode === 'history') for (const item of original.bank!.slice(5,7)) {
      const result = removeBankEntry(data, item.id)
      data = result.data
      removals.push({id: item.id, label:'Bank entry removed · ' + item.title, restore:result.saved!.undo!})
    }
    return {data, removals}
  })
  const [data, edit] = useState(initial.data)
  // The Bank's manage view needs the real bank actions; the example's own state stands in for the room.
  const live = useRef(data)
  live.current = data
  const bankState = useBankState({
    data, live: () => live.current, edit: (next) => { live.current = next; edit(next) }, say,
    go: noop, showTiles: noop, setTileArrivals: noop, showHistory: noop, pushChip: noop, noteOrigin: noop, reveal: noop,
    record(next, change) {
      live.current = next
      edit(next)
      return () => {
        const refusal = change.refusal?.(live.current)
        if (refusal) return refusal
        const back = change.undo(live.current)
        live.current = back
        edit(back)
        return undefined
      }
    },
  })
  const changes: LibraryChange[] = initial.removals.filter(row => !data.bank?.some(e => e.id === row.id))
    .map(row => ({...row, undo: () => edit(row.restore(data))}))
  function showEntry(id: string, fromQuickOpen = false) {
    reveal(id)
    bump(value => value + 1)
    if (fromQuickOpen) {
      const item = data.bank?.find(candidate => candidate.id === id)
      if (item) say(`Opened “${item.title}” from Quick Open.`)
    }
  }
  function backToLibrary() {
    reveal('')
    if (mode === 'quick-open') say(quickOpenCue)
  }
  if (desk) return <><label>Sample draft <input value={draft} onChange={e => type(e.target.value)} /></label>
    <button onClick={() => show(false)}>Open Library</button></>
  return <>
    {mode === 'quick-open' && <QuickOpenExample data={data} cue={cue} openEntry={id => showEntry(id, true)} />}
    {entry ? <>
      <button onClick={backToLibrary}>Back to Library</button>
      <BankModule entries={data.bank ?? []} onClose={backToLibrary} highlight={{entryId:entry, nonce}} />
    </> : <>
      {mode === 'continue' && <button onClick={() => show(true)}>Continue here</button>}
      <SubjectLibrary port={port} data={data} section={section} onSection={select} busy={false}
        changes={changes} onUndoChange={id => changes.find(c => c.id === id)?.undo?.()}
        onRevealBankEntry={item => showEntry(item.id)} onOpenSaved={noop} onRenameSaved={noop}
        onRemoveSaved={noop} onOpenModule={noop} onDeleteModule={noop} onSaveModule={noop}
        onOpenPage={(ti, i) => say(`Opened the lesson “${data.threads[ti]?.entries[i]?.tool?.title ?? 'lesson'}”.`)}
        onWriteAnnotation={(ti, i, text) => edit({ ...data, threads: data.threads.map((t, j) => j !== ti ? t
          : { ...t, entries: t.entries.map((e, k) => k === i ? { ...e, annotation: text || undefined } : e) }) })}
        onEdit={edit} {...(mode === 'manage' ? { bank: bankState } : {})} />
      {mode === 'manage' && cue && <p role="status">{cue}</p>}
      {mode === 'notes' && cue && <p role="status">{cue}</p>}
      {mode === 'teacher' && <TeacherPayload data={data} />}
    </>}
  </>
}

// The notes part of the next message, computed by the same function a real message uses.
function TeacherPayload({ data }: { data: Subject }) {
  const notes = learnerNotesForTeacher(data)
  return <section aria-label="What the next message carries" style={{ display: 'grid', gap: 4 }}>
    <strong>What the next message carries from Notes</strong>
    {notes
      ? <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.78rem' }}>{JSON.stringify(notes, null, 2)}</pre>
      : <p style={{ margin: 0 }}>Nothing from Notes: every note is kept back.</p>}
  </section>
}

export function VisualLibraryLab({lab}: {lab: VisualCheckLab}) {
  const [page, go] = useState<Page>('Learn')
  const [failed, fail] = useState(false)
  if (lab.kind === 'saving') return <div><small>Simulation · temporary data</small><Saving mode={lab.mode}/></div>
  if (lab.kind === 'library') return <Library mode={lab.mode} />
  if (lab.mode === 'lazy') return <>
    <button onClick={() => fail(!failed)}>{failed ? 'Try again' : 'Simulate loading error'}</button>
    <output>{failed ? 'Panel unavailable' : 'Panel ready'}</output>
  </>
  return <><SubjectTabs page={page} go={go} disabled={false} />
    {page === 'Library' ? <Library mode="search" /> : <output>{page}</output>}</>
}
