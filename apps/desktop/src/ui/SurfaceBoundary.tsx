import { Component, type ReactNode } from 'react'
import './surface.css'

// A lazy surface that fails to load, or throws while rendering, must not take the study room
// with it: the composer's draft and the work on the desk stay exactly where they were. This
// boundary is the smallest calm answer — one line, one way out — and its Close runs the same
// close handler the surface already has. A failed import can be fetched again (the caller
// creates a fresh lazy component for the retry). A render error is different: retrying the
// same broken render is offered at most once, then only the way out remains.
type Props = {
  /** The surface's own close: it puts the room back the way it was before the panel opened. */
  close?: () => void
  /** Text for the close button; the Shell calls it Back to subjects. */
  closeLabel?: string
  /** Fetch the failed surface again. The caller creates a fresh lazy component for the retry. */
  retry?: () => void
  children: ReactNode
}

type State = { failed: boolean; error?: unknown }

function failedImport(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|dynamically imported module|Loading chunk .* failed|ChunkLoadError|chunk failed to load|chunk did not load|failed to load module|failed to import|import failed/i.test(
    message,
  )
}

export class SurfaceBoundary extends Component<Props, State> {
  state: State = { failed: false }
  // Kept on the instance so a render that throws again before committing cannot lose it.
  retried = false

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { failed: true, error }
  }

  retry = () => {
    // A failed import is fetched again on every try; only a render retry spends the one allowance.
    if (!failedImport(this.state.error)) this.retried = true
    this.props.retry?.()
    this.setState({ failed: false, error: undefined })
  }

  render() {
    if (!this.state.failed) return this.props.children
    const { close, closeLabel, retry } = this.props
    const importError = failedImport(this.state.error)
    const canRetry = !!retry && (importError || !this.retried)
    return (
      <div className="surface-fallback" role="alert">
        <p>This panel couldn’t open. Your work is saved.</p>
        {(canRetry || close) && (
          <div className="surface-actions">
            {canRetry && (
              <button type="button" className="primary" onClick={this.retry}>
                Try again
              </button>
            )}
            {close && (
              <button type="button" className="outline" onClick={close}>
                {closeLabel ?? 'Close'}
              </button>
            )}
          </div>
        )}
      </div>
    )
  }
}
