import { helpKinds, isStuck, stepProgress, taskHash } from '../learning'
import type {
  EvidenceRecord,
  Overview,
  OverviewPatch,
  ParkRequest,
  StrugglePatch,
  Subject,
  WorkspaceModule,
} from '../contracts'
import { changeMain, guidance, mainThread } from './guidance'

export type Clock = { now: number; day: string; id: () => string }
export type StepAt = { thread: string; board: number; step: number }
export type SavedChange = {
  kind: 'overview' | 'struggle' | 'park' | 'path' | 'profile' | 'module'
  label: string
  undo?: (data: Subject) => Subject
}

const maxEvidence = 4000
const maxActiveStruggles = 12
const noHelp = { hint: 0, walkthrough: false, visual: false }

// The step a learner is on: the main board's, or the given activity tile's own entry and step.
export function stepAt(data: Subject, module?: WorkspaceModule): StepAt | undefined {
  const thread = mainThread(data)
  if (module) {
    if (module.kind !== 'activity' || module.entryIndex === undefined || !thread.entries[module.entryIndex]?.tool) return
    return { thread: thread.id, board: module.entryIndex, step: module.work.index }
  }
  const board = thread.entries[thread.current]
  if (!board?.tool) return
  return { thread: thread.id, board: thread.current, step: board.work.index }
}

function boardOf(data: Subject, at: StepAt) {
  return data.threads.find((t) => t.id === at.thread)?.entries[at.board]
}

function stepCount(data: Subject, at: StepAt) {
  const tool = boardOf(data, at)?.tool
  if (tool?.kind === 'steps') return tool.steps.length
  if (tool?.kind === 'cards') return tool.cards.length
  return 1
}

export function taskOf(data: Subject, at: StepAt) {
  const tool = boardOf(data, at)?.tool
  if (!tool) return taskHash(at.thread + ':' + at.board + ':' + at.step)
  const prompt =
    tool.kind === 'steps'
      ? tool.steps[at.step]?.ask
      : tool.kind === 'cards'
        ? tool.cards[at.step]?.ask
        : tool.kind === 'canvas'
          ? tool.question?.ask
          : undefined
  return taskHash(tool.title + '\n' + (prompt ?? ''))
}

function sameStep(a: StepAt, b: StepAt) {
  return a.thread === b.thread && a.board === b.board && a.step === b.step
}

export function noteHelp(data: Subject, at: StepAt, kind: 'hint' | 'walkthrough' | 'visual'): Subject {
  const current = data.pendingHelp && sameStep(data.pendingHelp, at) ? data.pendingHelp : { ...at, ...noHelp }
  const next =
    kind === 'hint'
      ? { ...current, hint: Math.min(3, current.hint + 1) }
      : { ...current, [kind]: true }
  return { ...data, pendingHelp: next }
}

export function recordStep(
  data: Subject,
  at: StepAt,
  result: EvidenceRecord['result'],
  keyed: boolean,
  clock: Clock,
): Subject {
  const task = taskOf(data, at)
  const evidence = data.evidence ?? []
  const pending = data.pendingHelp && sameStep(data.pendingHelp, at) ? data.pendingHelp : undefined
  const seen = evidence.some((r) => r.task === task && (r.result === 'revealed' || r.help.revealed))
  const topicId = boardOf(data, at)?.topicId
  const record: EvidenceRecord = {
    id: clock.id(),
    thread: at.thread,
    at: clock.now,
    day: clock.day,
    ...(topicId ? { topicId } : {}),
    board: at.board,
    step: at.step,
    task,
    result,
    keyed,
    help: {
      hint: pending?.hint ?? 0,
      walkthrough: pending?.walkthrough ?? false,
      visual: pending?.visual ?? false,
      revealed: seen,
    },
  }
  const solved = result === 'match' || result === 'continue'
  const next: Subject = {
    ...data,
    evidence: [...evidence, record].slice(-maxEvidence),
    pendingHelp: solved ? undefined : data.pendingHelp,
  }
  if (!solved) return next
  // Only finishing the path's current step moves the path; an older board doesn't.
  const finished = at.step + 1 >= stepCount(data, at) && !!topicId && topicId === data.journey?.next
  return finished ? advancePath(next, clock.now) : next
}

// Move to the next path step that still needs work. Never asks the teacher.
export function advancePath(data: Subject, now: number): Subject {
  const journey = data.journey
  if (!journey) return data
  const progress = stepProgress(data.evidence ?? [], now)
  const parked = new Set((data.parked ?? []).map((p) => p.topicId).filter(Boolean))
  const current = journey.steps.findIndex((s) => s.id === journey.next)
  const order = [...journey.steps.slice(current + 1), ...journey.steps.slice(0, Math.max(0, current))]
  const target = order.find((s) => progress.get(s.id)?.level !== 'independent' && !parked.has(s.id))
  return target ? { ...data, journey: { ...journey, next: target.id } } : data
}

export function overviewOf(data: Subject): Overview | undefined {
  if (data.overview) return data.overview
  if (!data.deadline) return
  return {
    kind: 'exam',
    title: data.name,
    dates: [{ label: 'Deadline', date: data.deadline }],
    measures: [],
    materials: [],
  }
}

// Set the key even when it was absent before: callers merge results as patches.
function restore<K extends keyof Subject>(key: K, value: Subject[K]) {
  return (data: Subject): Subject => ({ ...data, [key]: value })
}

// The teacher sends one item at a time, so lists grow and update by label.
function mergeByLabel<T extends { label: string }>(base: T[], patch: T[] | undefined, max: number) {
  if (!patch) return base
  const out = [...base]
  for (const item of patch) {
    const i = out.findIndex((x) => x.label.toLowerCase() === item.label.toLowerCase())
    if (i >= 0) out[i] = { ...out[i]!, ...item }
    else out.push(item)
  }
  return out.slice(-max)
}

export function applyOverview(data: Subject, patch: OverviewPatch): { data: Subject; saved?: SavedChange } {
  if (!Object.keys(patch).length) return { data }
  const base: Overview = overviewOf(data) ?? { kind: 'course', title: data.name, dates: [], measures: [], materials: [] }
  const overview: Overview = {
    ...base,
    ...patch,
    dates: mergeByLabel(base.dates, patch.dates, 6),
    measures: mergeByLabel(base.measures, patch.measures, 12),
    materials: mergeByLabel(base.materials, patch.materials, 16),
  }
  return {
    data: { ...data, overview },
    saved: { kind: 'overview', label: 'Saved to overview', undo: restore('overview', data.overview) },
  }
}

export function applyStruggles(
  data: Subject,
  patch: StrugglePatch,
  clock: Clock,
): { data: Subject; saved?: SavedChange } {
  const known = new Set((data.evidence ?? []).map((r) => r.id))
  let struggles = (data.struggles ?? []).map((s) =>
    patch.resolve?.includes(s.id) && s.status === 'active' ? { ...s, status: 'resolved' as const } : s,
  )
  let changed = struggles.some((s, i) => s !== data.struggles?.[i])
  for (const note of patch.add ?? []) {
    if (!note.evidence.every((id) => known.has(id))) continue
    if (struggles.filter((s) => s.status === 'active').length >= maxActiveStruggles) break
    struggles = [...struggles, { ...note, id: clock.id(), status: 'active' as const }].slice(-40)
    changed = true
  }
  if (!changed) return { data }
  return {
    data: { ...data, struggles },
    saved: { kind: 'struggle', label: 'Saved to watch for', undo: restore('struggles', data.struggles) },
  }
}

export function parkStep(data: Subject, at: StepAt, request: ParkRequest, clock: Clock) {
  const parkId = clock.id()
  const topicId = boardOf(data, at)?.topicId
  const recorded = recordStep(data, at, 'parked', false, clock)
  const item = { id: parkId, ...at, ...(topicId ? { topicId } : {}), ...request }
  return { data: { ...recorded, parked: [...(data.parked ?? []), item].slice(-30) }, parkId }
}

export function unpark(data: Subject, parkId: string): Subject {
  const item = data.parked?.find((p) => p.id === parkId)
  if (!item) return data
  const journey = data.journey
  const next = {
    ...data,
    parked: data.parked!.filter((p) => p !== item),
    ...(journey && item.topicId && journey.steps.some((s) => s.id === item.topicId)
      ? { journey: { ...journey, next: item.topicId } }
      : {}),
  }
  const thread = mainThread(next)
  const board = thread.entries[item.board]
  if (thread.id !== item.thread || !board?.tool) return next
  return changeMain(next, {
    current: item.board,
    entries: thread.entries.map((e, i) =>
      i === item.board && (e.tool?.kind === 'steps' || e.tool?.kind === 'cards')
        ? { ...e, work: { ...e.work, index: item.step } }
        : e,
    ),
  })
}

export type PathLevel = 'not checked' | 'with help' | 'reviewed' | 'independent' | 'parked'

// What the evidence says about each path step, for the learner's own view.
export function pathLevels(data: Subject, now: number): Map<string, PathLevel> {
  const progress = stepProgress(data.evidence ?? [], now)
  const parked = new Set((data.parked ?? []).map((p) => p.topicId).filter(Boolean))
  return new Map(
    guidance(data).steps.map((s) => [s.id, parked.has(s.id) ? 'parked' : (progress.get(s.id)?.level ?? 'not checked')]),
  )
}

export function stuckAt(data: Subject) {
  const at = stepAt(data)
  return !!at && isStuck(data.evidence ?? [], at)
}

function describeHelp(record: EvidenceRecord) {
  const { help } = record
  const parts: string[] = []
  if (help.hint) parts.push(help.hint === 1 ? 'a hint' : help.hint + ' hints')
  if (help.walkthrough) parts.push('a walkthrough')
  if (help.visual) parts.push('a visual')
  if (help.revealed || record.result === 'revealed') parts.push('seeing the answer')
  if (!parts.length && record.result === 'parked') parts.push('setting it aside')
  return parts.join(' and ')
}

export function openingOffer(data: Subject, today: string): { topicId?: string; text: string } | undefined {
  const evidence = data.evidence ?? []
  const at = stepAt(data)
  const topic = at ? boardOf(data, at)?.topicId : undefined
  // A board on a path topic only recalls that topic's last attempt, never another topic's.
  const latest = topic ? evidence.findLast((r) => r.topicId === topic) : evidence.at(-1)
  if (!latest || latest.day >= today) return
  const assisted =
    latest.result === 'revealed' || latest.result === 'parked' || helpKinds(latest.help) > 0 || latest.help.revealed
  if (!assisted) return
  return {
    ...(latest.topicId ? { topicId: latest.topicId } : {}),
    text: 'Last time this took ' + describeHelp(latest) + '. Try one fresh question first?',
  }
}
