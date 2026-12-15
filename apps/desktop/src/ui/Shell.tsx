import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowRight, Radio } from 'lucide-react'
import { openPractice, type Practice } from '../app'
import type { StudioPort, StudyStore, TeacherPort } from '../contracts'
import { Studio } from './Studio'
import { SubjectPrint } from './SubjectPrint'
import { Appearance, useAppearanceRoot } from './Appearance'
import { Modal } from './StudySetup'
import { SurfaceBoundary } from './SurfaceBoundary'

const loadThread = () => import('./Thread').then((module) => ({ default: module.Thread }))

type Props = { mode: 'local' | 'demo'; studio?: StudioPort; children?: ReactNode; store?: StudyStore; teacher?: TeacherPort }

export function Shell({ mode, children, store, teacher, studio }: Props) {
  useAppearanceRoot()
  const [demo, setDemo] = useState(mode === 'demo')
  const [practice, setPractice] = useState<Practice>()
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [settings, showSettings] = useState(false)
  const [threadAttempt, retryThread] = useState(0)
  const Thread = useMemo(() => lazy(loadThread), [threadAttempt])
  const retrySurface = () => retryThread((attempt) => attempt + 1)
  const backToSubjects = () => {
    retryThread((attempt) => attempt + 1)
    setPractice(undefined)
    setFailed(false)
    setLoading(false)
    setDemo(false)
  }

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const mac = /Mac|iPhone|iPad/.test(window.navigator.platform)
      if (!(event.metaKey || (!mac && event.ctrlKey)) || event.altKey || event.shiftKey || event.isComposing) return
      if (event.key !== ',') return
      // The room owns its own Settings when a subject is open.
      if (document.querySelector('.study-room')) return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      showSettings(true)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])

  async function start() {
    if (!store) return
    setLoading(true)
    setFailed(false)
    try {
      setPractice(await openPractice(store))
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const demoThread = (
    <SurfaceBoundary retry={retrySurface} close={backToSubjects} closeLabel="Back to subjects">
      <Suspense fallback={<p role="status">Opening the demo…</p>}>
        <Thread teacher={teacher ?? ({ stream: async function* () {} } as TeacherPort)} />
      </Suspense>
    </SurfaceBoundary>
  )

  return <div className="shell">
    <header className="brandbar">
      <strong><span className="logo" aria-hidden="true" /> Prentis</strong>
      {(demo || practice) && <span className="mode"><Radio size={15} />{practice ? 'Local practice' : 'Demo'} · simulated teacher</span>}
    </header>
    {practice && teacher ? (
      <SurfaceBoundary retry={retrySurface} close={backToSubjects} closeLabel="Back to subjects">
        <Suspense fallback={<p role="status">Opening saved practice…</p>}>
          <Thread teacher={teacher} practice={practice} />
        </Suspense>
      </SurfaceBoundary>
    ) : demo ? (children ?? demoThread) : studio ? <Studio port={studio} store={store} examples={<>
      <p>Explore missed wake-ups with the scripted teacher.</p>
      <button onClick={start} disabled={loading}>Open saved practice</button>
      <button onClick={()=>setDemo(true)} disabled={loading}>Try the demo</button>
      {failed && <p role="alert">Couldn’t open saved practice. Try again.</p>}
    </>}/> : <main className="welcome">
      <h1>Welcome to Prentis</h1>
      <div className="subject-folder">
        <div className="folder-print" aria-hidden="true"><SubjectPrint /></div>
        <strong>Operating Systems</strong>
        <p>Explore missed wake-ups with a scripted teacher. Continue where you left off or try a temporary demo.</p>
      </div>
      {store && teacher && <button className="primary" disabled={loading} onClick={start}>
        {loading ? 'Opening…' : 'Open saved practice'} <ArrowRight />
      </button>}
      <button disabled={loading} onClick={() => setDemo(true)}>Try the demo</button>
      <small>Offline · Practice stays on this Mac. Demo work clears on close.</small>
      {failed && <p role="alert">Couldn’t open saved practice. Your data hasn’t been reset. Try again or use the temporary demo.</p>}
    </main>}
    {settings && (
      <Modal title="Settings" close={() => showSettings(false)} className="appearance-dialog">
        <Appearance />
      </Modal>
    )}
  </div>
}
