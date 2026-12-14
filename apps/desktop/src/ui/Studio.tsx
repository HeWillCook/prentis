import { folderColor } from './folderColor'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, FolderOpen, Plus, Settings2 } from 'lucide-react'
import { newSubject, type SessionSummary } from '../app'
import { teacherModels, modelNames, type StudioPort, type StudyStore, type Subject } from '../contracts'
import { Modal, Setup } from './StudySetup'
import { StudyRoom } from './StudyRoom'
import { SurfaceBoundary } from './SurfaceBoundary'
import { usePreference } from './usePreference'
import { DraftingPrint } from './DraftingPrint'
import { DrawingSession } from './Illustration'
import './studio.css'
import './studio-drafting.css'

// Editing the profile is a deliberate click; its form is fetched then, never with the desk.
const ProfileView = lazy(() => import('./ProfileView').then((module) => ({ default: module.ProfileView })))

// The dev-only visual check subject is kept out of onboarding decisions and listed last.
// Loaded through a guarded dynamic import so production carries none of the harness.
async function loadVisualCheckSubjectId(): Promise<string | undefined> {
  if (!import.meta.env.DEV) return undefined
  try {
    const module = await import('./VisualCheck')
    return module.VISUAL_CHECK_SUBJECT_ID
  } catch {
    return undefined
  }
}

function Create({
  create,
  close,
  folder,
}: {
  folder: boolean
  create: (s: Subject) => Promise<void>
  close: () => void
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, fail] = useState('')
  return (
    <Modal
      title="New subject"
      close={() => {
        if (!busy) close()
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!name.trim() || busy) return
          setBusy(true)
          try {
            await create(newSubject(crypto.randomUUID(), name.trim()))
          } catch (reason) {
            fail(
              typeof reason === 'string' ? reason : 'Couldn’t save. Choose a private folder and try again.',
            )
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          Subject name
          <input
            required
            autoFocus
            maxLength={100}
            placeholder="Course or skill"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <small>
          {folder
            ? 'Choose a private folder next. Your files, lessons and drafts will travel together inside it.'
            : 'Your teacher will help you set a goal and decide where to begin.'}
        </small>
        {failed && <p role="alert">{failed}</p>}
        <div className="study-line">
          <button type="button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button className="primary" disabled={!name.trim() || busy}>
            {folder ? 'Choose folder…' : 'Create subject'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function Studio({
  port,
  store,
  examples,
}: {
  port: StudioPort
  store?: StudyStore
  examples: ReactNode
}) {
  const [install, choose] = usePreference('installation', ['local', 'managed'])
  const [model, changeModel] = usePreference('teacherModel', teacherModels)
  const [onboarding, finish] = usePreference('teacherSetup', ['new', 'connected', 'local'])
  const [setup, show] = useState(false)
  const [profile, showProfile] = useState(false)
  const [list, setList] = useState<{ id: string; name: string }[]>([])
  const [devId, setDevId] = useState<string>()
  const [current, open] = useState<{ data: Subject; revision: number }>()
  const [working, setWorking] = useState<typeof current>()
  // What the last visit changed, said once on the Subjects screen. Session-only: it is never
  // stored, and opening a subject clears it (LA28).
  const [lastSession, setLastSession] = useState<SessionSummary>()
  // The line is shown in a live region, and a region that arrives with its text already in
  // it is not announced. So the empty region is mounted with the Subjects screen and the
  // line fills it a tick later; that one frame is the price of a screen reader hearing it.
  const [announced, announce] = useState<SessionSummary>()
  useEffect(() => {
    const timer = window.setTimeout(() => announce(lastSession), 0)
    return () => window.clearTimeout(timer)
  }, [lastSession])
  const [notice, notify] = useState<{ id: string; status: string }>()
  const saves = useRef(new Map<string, () => Promise<number | null>>()).current
  const [closeFailed, failClose] = useState(false)
  async function saveThenClose(target: StudyStore) {
    try {
      const results = await Promise.all([...saves.values()].map((save) => save()))
      if (results.every(Boolean)) await target.finishClose()
      else failClose(true)
    } catch {
      failClose(true)
    }
  }
  useEffect(() => {
    if (!store) return
    void store
      .watchClose(() => void saveThenClose(store))
      .catch(() => fail('Couldn’t monitor window closing.'))
  }, [store, saves])
  const [error, fail] = useState('')
  const [busy, loading] = useState(false)
  const [creating, create] = useState(false)
  const request = useRef(0)
  async function refresh() {
    const id = ++request.current
    fail('')
    try {
      const [rows, dev] = await Promise.all([port.list(), loadVisualCheckSubjectId()])
      if (id === request.current) {
        setList(rows)
        setDevId(dev)
      }
    } catch {
      fail('Couldn’t load saved subjects.')
    }
  }
  useEffect(() => {
    void refresh()
  }, [port])
  async function resume(id?: string) {
    fail('')
    setLastSession(undefined)
    if (working && id === working.data.id) {
      notify(undefined)
      open(working)
      return
    }
    loading(true)
    try {
      const row = id ? await port.load(id) : await port.folder?.open?.()
      if (row) {
        open(row)
        if (row.data.id === notice?.id) notify(undefined)
      }
    } catch (e) {
      fail(
        typeof e === 'string' ? e : 'Couldn’t open this subject. Check the folder and its Study.json file.',
      )
    } finally {
      loading(false)
    }
  }
  const subjects = devId ? list.filter((row) => row.id !== devId) : list
  const devRow = devId ? list.find((row) => row.id === devId) : undefined
  const rows = devRow ? [...subjects, devRow] : subjects
  const hasSubjects = subjects.length > 0
  return (
    <DrawingSession>
      {closeFailed && store && (
        <div className="save-error" role="alert">
          Couldn’t save before closing. Retry the save, or close without saving to lose unsaved changes.
          <button
            className="outline"
            onClick={() => void saveThenClose(store)}
          >
            Retry save
          </button>
          <button onClick={() => void store.finishClose()}>Close without saving</button>
        </div>
      )}
      {[current, working !== current ? working : undefined].map(
        (room) =>
          room && (
            <StudyRoom
              key={room.data.id}
              port={port}
              saves={saves}
              initial={room}
              visible={room === current}
              otherTeacher={working && working !== room ? working.data.name : undefined}
              working={(busy) => {
                if (busy) {
                  notify(undefined)
                  setWorking(room)
                } else setWorking((before) => (before === room ? undefined : before))
              }}
              notify={(status) => notify({ id: room.data.id, status })}
              install={install}
              model={model}
              setup={() => show(true)}
              home={(summary) => {
                setLastSession(summary)
                open(undefined)
                void refresh()
              }}
            />
          ),
      )}
      {!current && (
        <main className="studio-home">
          <div className={hasSubjects ? 'shelf' : 'start-sheet'}>
            {!hasSubjects && (
              <div className="folder-print">
                <DraftingPrint />
              </div>
            )}
            {!hasSubjects && onboarding === 'new' ? (
              <>
                <h1>Meet your teacher</h1>
                <p>
                  Connect your Google account through Antigravity. Then bring a goal or a set of notes and
                  plan your first lesson together.
                </p>
                <div className="study-line">
                  <button className="primary" onClick={() => show(true)}>
                    Set up my teacher
                  </button>
                  <button onClick={() => finish('local')}>Start offline</button>
                  {port.folder?.open && (
                    <button disabled={busy || !!working} onClick={() => resume()}>
                      Open folder
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h1>{hasSubjects ? 'Your subjects' : 'What are you learning?'}</h1>
                <p>
                  {hasSubjects
                    ? 'Pick up where you left off.'
                    : 'Give your subject a name. You and your teacher can work out the rest together.'}
                </p>
                {error && (
                  <p role="alert">
                    {error} Use Open folder if you moved the subject.{' '}
                    <button onClick={refresh}>Try again</button>
                  </p>
                )}
                <div className="last-session" data-shown={!!announced}>
                  <p role="status">
                    {announced && (
                      <>
                        Last session · {announced.parts.join(' · ')}
                        {announced.nextDue && (
                          <>
                            {' '}
                            <span data-time>· next review {announced.nextDue}</span>
                          </>
                        )}
                      </>
                    )}
                  </p>
                  {announced && (
                    <button aria-label="Dismiss last session" onClick={() => setLastSession(undefined)}>
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                </div>
                <div className="subject-folders">
                  {rows.map((row) => (
                    <button
                      key={row.id}
                      aria-label={row.name}
                      className="subject-row"
                      data-folder={folderColor(row.id)}
                      disabled={busy}
                      onClick={() => resume(row.id)}
                    >
                      <span className="key">
                        <FolderOpen />
                      </span>
                      <span className="folder-name">
                        {row.name}
                        {row.id === devId && <small className="dev-tag">Dev</small>}
                      </span>
                      {notice?.id === row.id ? (
                        <small role="status">{notice.status}</small>
                      ) : working?.data.id === row.id ? (
                        <small role="status">Teacher working…</small>
                      ) : null}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
                <div className="study-line">
                  <button className="primary" disabled={busy} onClick={() => create(true)}>
                    <Plus /> New subject
                  </button>
                  {port.folder?.open && (
                    <button disabled={busy || !!working} onClick={() => resume()}>
                      <FolderOpen /> Open folder
                    </button>
                  )}
                  <button disabled={busy || !!working} onClick={() => show(true)}>
                    <Settings2 /> Teacher · {modelNames[model]}
                  </button>
                </div>
              </>
            )}
            {error && !hasSubjects && onboarding === 'new' && (
              <p role="alert">
                {error} <button onClick={refresh}>Retry</button>
              </p>
            )}
            {!working && (
              <details>
                <summary>Operating Systems example</summary>
                {examples}
              </details>
            )}
          </div>
        </main>
      )}
      {creating && (
        <Create
          folder={!!port.folder?.create}
          close={() => create(false)}
          create={async (data) => {
            const row = port.folder?.create
              ? await port.folder.create(data)
              : { data, revision: await port.save(data, 0) }
            if (row) {
              create(false)
              setLastSession(undefined)
              open(row)
            }
          }}
        />
      )}
      {setup && (
        <Setup
          port={port}
          install={install}
          choose={choose}
          model={model}
          changeModel={changeModel}
          offline={() => finish('local')}
          connected={() => finish('connected')}
          close={() => show(false)}
          contract={current?.data.contract}
          openProfile={
            port.loadProfile
              ? () => {
                  show(false)
                  showProfile(true)
                }
              : undefined
          }
        />
      )}
      {profile && (
        <SurfaceBoundary close={() => showProfile(false)}>
          <Suspense fallback={null}>
            <ProfileView port={port} close={() => showProfile(false)} />
          </Suspense>
        </SurfaceBoundary>
      )}
    </DrawingSession>
  )
}
