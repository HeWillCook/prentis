import { Component, type ReactNode } from 'react'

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
        <p>The sitting couldn’t open. Your work is saved.</p>
        <div className="study-line">
          <button type="button" onClick={this.props.onAbandon}>
            Abandon
          </button>
        </div>
      </section>
    )
  }
}
