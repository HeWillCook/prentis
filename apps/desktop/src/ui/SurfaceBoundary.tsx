import { Component, type ReactNode } from 'react'
import './surface.css'

// A lazy surface that fails to load, or throws while rendering, must not take the study room
// with it: the composer's draft and the work on the desk stay exactly where they were. This
// boundary is the smallest calm answer — one line, one way out — and its Close runs the same
// close handler the surface already has. No new dependency, no retry loop.
type Props = {
  /** The surface's own close: it puts the room back the way it was before the panel opened. */
  close?: () => void
  children: ReactNode
}

type State = { failed: boolean }

export class SurfaceBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    const { close } = this.props
    return (
      <div className="surface-fallback" role="alert">
        <p>This panel couldn’t open. Your work is saved.</p>
        {close && (
          <button type="button" className="outline" onClick={close}>
            Close
          </button>
        )}
      </div>
    )
  }
}
