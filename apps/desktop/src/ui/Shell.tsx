import { useState, type ReactNode } from 'react'
import { ArrowRight, Radio } from 'lucide-react'
import { openPractice, type Practice } from '../app'
import type { StudyStore, TeacherPort } from '../contracts'
import { Thread } from './Thread'
import { Appearance } from './Appearance'

type Props = { mode: 'local' | 'demo'; children?: ReactNode; store?: StudyStore; teacher?: TeacherPort }

export function Shell({ mode, children, store, teacher }: Props) {
  const [demo, setDemo] = useState(mode === 'demo')
  const [practice, setPractice] = useState<Practice>()
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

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

  return <div className="shell">
    <header className="brandbar">
      {(demo || practice) && <>
        <strong><span className="logo" aria-hidden="true" /> Manywise</strong>
        <span className="mode"><Radio size={15} />{practice ? 'Local practice' : 'Demo'} · simulated teacher</span>
      </>}
      <Appearance />
    </header>
    {practice && teacher ? <Thread teacher={teacher} practice={practice} /> : demo ? children : <main className="welcome">
      <span className="logo" aria-hidden="true" />
      <h1>Welcome to Manywise</h1>
      <p>Explore missed wake-ups in Operating Systems with a scripted teacher. Continue where you left off or try a temporary demo.</p>
      {store && teacher && <button className="primary" disabled={loading} onClick={start}>
        {loading ? 'Opening…' : 'Open saved practice'} <ArrowRight />
      </button>}
      <button disabled={loading} onClick={() => setDemo(true)}>Try the demo</button>
      <small>Offline · Practice stays on this Mac. Demo work clears on close.</small>
      {failed && <p role="alert">Couldn’t open saved practice. Your data hasn’t been reset. Try again or use the temporary demo.</p>}
    </main>}
  </div>
}
