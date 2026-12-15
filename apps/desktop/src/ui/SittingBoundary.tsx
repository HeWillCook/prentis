import { Component, useState, type ReactNode } from 'react'
import { Modal } from './StudySetup'

// The sitting surface is the only thing below the subject bar during a sitting. If its lazy
// chunk or render fails, the fallback still offers Abandon so nobody is ever stuck in it.
export class SittingBoundary extends Component<
  { onAbandon: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section
        className="sitting-surface"
        role="alert"
        style={{ maxWidth: 860, margin: '24px auto', padding: 24 }}
      >
        <h1>Exam sitting</h1>
        <p>The sitting couldn’t open. Your work is kept in this window.</p>
        <div className="study-line">
          <button type="button" onClick={this.props.onAbandon}>
            Abandon
          </button>
        </div>
      </section>
    )
  }
}

// The Suspense fallback while the sitting chunk loads. A hung chunk must never trap the
// learner: the same confirmed Abandon path stays reachable before the surface arrives.
export function SittingFallback({ onAbandon }: { onAbandon: () => void }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <section
      className="sitting-surface"
      style={{ maxWidth: 860, margin: '24px auto', padding: 24 }}
    >
      <p className="sitting-notice" role="status">
        Opening sitting…
      </p>
      <div className="study-line">
        <button type="button" className="outline" onClick={() => setConfirming(true)}>
          Abandon
        </button>
      </div>
      {confirming && (
        <Modal title="Abandon the sitting?" close={() => setConfirming(false)}>
          <p>This sitting will be marked incomplete. Your work is kept.</p>
          <div className="study-line">
            <button type="button" onClick={() => setConfirming(false)}>
              Keep working
            </button>
            <button type="button" className="primary" onClick={onAbandon}>
              Abandon sitting
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
