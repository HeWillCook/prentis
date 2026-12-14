import type { Entry, Explanation, SavedHelp, StudyThread } from '../contracts'
import { shareFocus } from '../agent'
import { focusChecks } from './beat'

// Only name visible values. The same list validates a pointer and supplies
// its original caption for local review after the learner moves on.
export function targets({ tool, work }: Pick<Entry, 'tool' | 'work'>) {
  const parts = new Map<string | number, string>()
  if (!tool) return parts
  parts.set('step', tool.title)
  if (tool.kind === 'canvas') {
    tool.blocks.forEach((block,i)=>parts.set(i+1, 'label' in block?block.label:block.kind==='note'?block.text.slice(0,300):block.kind))
    if (tool.question) parts.set('step', tool.question.ask)
    parts.set('control', tool.control.label + ' = ' + (work.value ?? tool.control.start))
  }
  if (tool.kind === 'beat') {
    const stageIdx = Math.min(work.beat?.stage ?? 0, tool.stages.length - 1)
    const stage = tool.stages[stageIdx]
    if (stage) {
      parts.set('step', stage.label)
      stage.blocks.forEach((block, i) => {
        const label =
          'title' in block && block.title
            ? block.title
            : 'label' in block && block.label
              ? block.label
              : 'prompt' in block
                ? block.prompt.slice(0, 200)
                : block.kind === 'note'
                  ? block.text.slice(0, 200)
                  : block.kind
        parts.set(i + 1, label)
        if ('id' in block && block.id) parts.set(block.id, label)
      })
    }
    if (tool.control) parts.set('control', tool.control.label + ' = ' + (work.value ?? tool.control.start))
  }
  if (tool.kind === 'steps') {
    parts.set('step', tool.steps[work.index]!.ask)
    for (let i = 0; i <= work.index; i++) parts.set(i + 1, 'Step ' + (i + 1) + ': ' + tool.steps[i]!.ask)
  }
  if (tool.kind === 'cards') parts.set('step', tool.cards[work.index]!.ask)
  if (tool.kind === 'diagram') tool.nodes.forEach((node, i) => parts.set(i + 1, node))
  if (tool.kind === 'ode') {
    const [a, b, initial] = work.params ?? [tool.a, tool.b, tool.initial]
    parts.set('a', 'Coefficient a = ' + a)
    parts.set('b', 'Constant b = ' + b)
    parts.set('initial', 'y(0) = ' + initial)
  }
  if (tool.kind === 'plot') {
    const [a, b, x] = work.params ?? [tool.a, tool.b, tool.x]
    parts.set('cutoff', 'Cutoff x = ' + x)
    parts.set('tail', 'Shaded tail · ' + (work.tail ?? tool.tail ?? 'left'))
    if (tool.family === 'normal') {
      parts.set('a', 'Mean = ' + a)
      parts.set('b', 'Standard deviation = ' + b)
      parts.set('sample', 'Sample n = ' + (work.sample ?? tool.sample ?? 1))
    } else if (tool.family === 'binomial') {
      parts.set('a', 'Trials = ' + a)
      parts.set('b', 'Chance = ' + b)
    } else parts.set('a', 'Rate = ' + a)
  }
  return parts
}

export function bindHelp(thread: StudyThread, action: Explanation): SavedHelp | undefined {
  const item = thread.entries[thread.current]!
  const { tool, work } = item
  if (!tool) return
  const help: SavedHelp = { at: thread.current, focus: JSON.stringify(shareFocus(tool, work, focusChecks)), action }
  if (action.kind === 'point') {
    if(action.mark){
     const block=tool.kind==='canvas'&&typeof action.target==='number'?tool.blocks[action.target-1]:undefined
     if(block?.kind!=='sketch'||!block.marks[action.mark-1])return
    }
    const pointedText = targets(item).get(action.target)
    return pointedText ? { ...help, pointedText } : undefined
  }
  if (action.kind !== 'compare') return help
  if ('sample' in action && tool.kind === 'plot' && tool.family === 'normal') {
    const [mean, sd] = work.params ?? [tool.a, tool.b]
    const sample = work.sample ?? tool.sample ?? 1
    if (sample !== action.sample) return { ...help, base: { kind: 'normal', mean, sd, sample } }
  }
  if ('initial' in action && tool.kind === 'ode') {
    const [a, b, initial] = work.params ?? [tool.a, tool.b, tool.initial]
    if (initial !== action.initial) return { ...help, base: { kind: 'ode', a, b, initial } }
  }
}

// A matching position alone is insufficient after editing an activity in its folder.
export function fitsWork(thread: StudyThread, help: SavedHelp) {
  if (thread.current !== help.at) return false
  const current = bindHelp(thread, help.action)
  return current?.focus === help.focus && JSON.stringify(current.base) === JSON.stringify(help.base)
}

export function activeExplanation(thread: StudyThread) {
  const item = thread.activeHelp === undefined ? undefined : thread.entries[thread.activeHelp]
  if (item?.help && fitsWork(thread, item.help)) return { entry: item, help: item.help }
}

export function visibleLesson(thread: StudyThread, includeHelp: boolean) {
  const entry = thread.entries[thread.current]!
  if(entry.continuation&&!entry.tool&&entry.insight)return JSON.stringify({kind:'reference',...entry.insight})
  const focus = shareFocus(entry.tool, entry.work, focusChecks)
  if (!focus) return ''
  const current = includeHelp && activeExplanation(thread)
  const visible = { ...focus, targets: [...targets(entry).keys()] }
  if (!current) return JSON.stringify(visible)
  const { action, variation } = current.help
  const explanation =
    action.kind === 'demonstrate'
      ? { ...action, tool: shareFocus(action.tool, current.entry.work, focusChecks) }
      : action.kind === 'compare' && variation !== undefined
        ? { ...action, ...('sample' in action ? { sample: variation } : { initial: variation }) }
        : action
  const context = JSON.stringify({ ...visible, explanation })
  if (context.length <= 12000) return context
  return JSON.stringify({ ...visible, explanation: { kind: action.kind, label: action.label } })
}
