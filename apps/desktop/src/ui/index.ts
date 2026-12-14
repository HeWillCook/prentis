import type { StudioPort } from '../contracts'

export { Shell } from './Shell'
export { Thread } from './Thread'

// Developer-only entry point. Kept as a guarded dynamic import so production carries none of it.
export async function startVisualCheck(port: StudioPort) {
  if (import.meta.env.DEV) {
    const module = await import('./VisualCheck')
    return module.startVisualCheck(port)
  }
}
