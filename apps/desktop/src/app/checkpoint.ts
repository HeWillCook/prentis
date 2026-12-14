import { shareFocus } from '../agent'
import { focusChecks } from './beat'
import type { Activity, SavedHelp, Work } from '../contracts'
import { targets } from './explanation'
import { localCheck } from '../teaching-tools'

export type Checkpoint = {
  check: string
  focus: string
  local?: ReturnType<typeof localCheck>
  location: 'exercise' | 'example' | 'review' | 'walkthrough'
}

export function checkpoint(tool: Activity, work: Work, location: Exclude<Checkpoint['location'],'walkthrough'>): Checkpoint {
  const visible = shareFocus(tool, work, focusChecks)!
  const response =
    tool.kind === 'quiz' ||
    tool.kind === 'cards' ||
    tool.kind === 'steps' ||
    (tool.kind === 'canvas' && !!tool.question && !!work.input.trim())
  const local = response ? localCheck(tool, work) : undefined
  const step = tool.kind === 'steps' || tool.kind === 'cards' ? ' · Step ' + (work.index + 1) : ''
  const check =
    tool.title +
    step +
    (response
      ? '\nMy answer: ' + work.input.trim()
      : tool.kind === 'diagram' && work.node
        ? '\nExplain step ' + work.node + ': ' + tool.nodes[work.node - 1]
        : '\nHelp me interpret this view.')
  const priorWork =
    tool.kind === 'steps' && work.index > 0
      ? tool.steps
          .slice(0, work.index)
          .map((_, i) => {
            const answer = work.responses?.[String(i)]?.input.trim()
            return answer ? { step: i + 1, answer } : undefined
          })
          .filter((item): item is { step: number; answer: string } => !!item)
      : []
  return {
    check,
    local,
    location,
    focus: JSON.stringify({
      ...visible,
      ...(priorWork.length ? { priorWork } : {}),
      targets: [...targets({ tool, work }).keys()],
      submission: location,
      keyMatches: local?.matches,
      answered: response,
    }),
  }
}

export function comparisonCheckpoint(help: SavedHelp, review: boolean): Checkpoint {
  const { action, base, variation } = help
  if (action.kind !== 'compare' || !base) throw Error('Missing comparison')
  const value = variation ?? ('sample' in action ? action.sample : action.initial)
  const location = review ? 'review' : 'example'
  return {
    check: 'Help me interpret this comparison. ' + action.label,
    location,
    focus: JSON.stringify({ kind: 'compare', submission: location, base, value, label: action.label }),
  }
}
