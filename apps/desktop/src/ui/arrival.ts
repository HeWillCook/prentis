import type { Entry } from '../contracts'

// A module the teacher has just finished, waiting to be built on the board.
// Kept in memory only: a reload, a reopen or the Notebook never replays it.
export type Arrival = { key: string; card: 'problem' | 'response'; say: string }

const drawing = new Set(['canvas', 'plot', 'ode', 'diagram'])

export const boardKey = (thread: string, index: number) => 'board:' + thread + ':' + index
export const sideKey = (thread: string, index: number) => 'side:' + thread + ':' + index

// Built from the saved entry, so the title is the validated, spoiler-checked one.
export function arrivalOf(thread: string, index: number, entry: Entry | undefined): Arrival | undefined {
  if (!entry) return
  if (entry.tool && !entry.plan) {
    const kind = drawing.has(entry.tool.kind) ? 'New drawing: ' : 'New practice: '
    return { key: boardKey(thread, index), card: 'problem', say: kind + entry.tool.title }
  }
  const action = entry.help?.action
  if (action && (action.kind === 'demonstrate' || action.kind === 'compare'))
    return { key: sideKey(thread, index), card: 'response', say: 'New example: ' + action.label }
  if (entry.walkthrough) return { key: sideKey(thread, index), card: 'response', say: 'New walkthrough: ' + entry.walkthrough.title }
}
