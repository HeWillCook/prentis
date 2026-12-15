import { Component, type ReactNode } from 'react'
import './surface.css'

// A lazy surface that fails to load, or throws while rendering, must not take the study room
// with it: the composer's draft and the work on the desk stay exactly where they were. This
// boundary is the smallest calm answer — one line, one way out — and its Close runs the same
// close handler the surface already has. When the caller can fetch the surface again, Try
// again resets the boundary and re-imports the chunk; a repeated failure lands back here.
type Props = {
  /** The surface's own close: it puts the room back the way it was before the panel opened. */
  close?: () => void
  /** Fetch the failed surface again. The caller creates a fresh lazy component for the retry. */
  retry?: () => void
  children: ReactNode
}

type State = { failed: boolean }

export class SurfaceBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  retry = () => {
    this.props.retry?.()
    this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    const { close, retry } = this.props
    return (
      <div className="surface-fallback" role="alert">
        <p>This panel couldn’t open. Your work is saved.</p>
        {(retry || close) && (
          <div className="surface-actions">
            {retry && (
              <button type="button" className="primary" onClick={this.retry}>
                Try again
              </button>
            )}
            {close && (
              <button type="button" className="outline" onClick={close}>
                Close
              </button>
            )}
          </div>
        )}
      </div>
    )
  }
}
