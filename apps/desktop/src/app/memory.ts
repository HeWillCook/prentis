import { effectiveEvidence, helpKinds, isStuck, sittingAllows, stepProgress, taskHash, type PathLevel } from '../learning'
import type {
  Beat,
  BeatBlock,
  EvidenceRecord,
  KeyDispute,
  Overview,
  OverviewPatch,
  ParkRequest,
  SlipClass,
  StrugglePatch,
  Subject,
  Work,
  WorkspaceModule,
} from '../contracts'
import { beatBlockKey, beatTaskKey } from './beat'
import { changeMain, guidance, mainThread } from './guidance'
import { guardedUndo, type KeyDisputeRefusal, type SavedChange } from './change'

// SavedChange and its refusal reasons live beside memory, not inside it: modules
// memory imports need to name them without closing a cycle.
export type { BankRefusal, ContractRefusal, KeyDisputeRefusal, Refusal, SavedChange } from './change'

export type Clock = { now: number; day: string; id: () => string }
export type StepAt = { thread: string; board: number; step: number }
export type KeyDisputeResult = { data: Subject; saved?: SavedChange; reason?: KeyDisputeRefusal | string }

export const maxEvidence = 4000
// Watch for holds at most 12 notes; the draft path says so when it cannot add one.
export const maxActiveStruggles = 12
const maxKeyDisputes = 200
const noHelp = { hint: 0, walkthrough: false, visual: false, reference: false }

// The step a learner is on: the main board's, or the given activity tile's own entry and step.
export function stepAt(data: Subject, module?: WorkspaceModule): StepAt | undefined {
  const thread = mainThread(data)
  if (module) {
    if (module.kind !== 'activity' || module.entryIndex === undefined || !thread.entries[module.entryIndex]?.tool) return
    const step = module.tool.kind === 'beat' ? (module.work.beat?.stage ?? 0) : module.work.index
    return { thread: thread.id, board: module.entryIndex, step }
  }
  const board = thread.entries[thread.current]
  if (!board?.tool) return
  const step = board.tool.kind === 'beat' ? (board.work.beat?.stage ?? 0) : board.work.index
  return { thread: thread.id, board: thread.current, step }
}

function boardOf(data: Subject, at: StepAt) {
  return data.threads.find((t) => t.id === at.thread)?.entries[at.board]
}

function activityAt(data: Subject, at: StepAt) {
  const entry = boardOf(data, at)
  if (at.thread === data.active) {
    const wsMod = data.workspace?.modules.find(
      (m) => m.kind === 'activity' && (m.entryIndex === at.board || (!entry?.tool && m.id === data.workspace?.focused)),
    )
    if (wsMod?.kind === 'activity') {
      return { tool: wsMod.tool, work: wsMod.work }
    }
  }
  return entry?.tool ? { tool: entry.tool, work: entry.work } : undefined
}

function stepCount(data: Subject, at: StepAt) {
  const tool = activityAt(data, at)?.tool
  if (tool?.kind === 'steps') return tool.steps.length
  if (tool?.kind === 'cards') return tool.cards.length
  if (tool?.kind === 'beat') return tool.stages.length
  return 1
}

export function taskOf(data: Subject, at: StepAt) {
  const active = activityAt(data, at)
  const tool = active?.tool
  if (!tool) return taskHash(at.thread + ':' + at.board + ':' + at.step)
  const beatVariantTag =
    tool.kind === 'beat'
      ? (() => {
          const st = tool.stages[at.step]
          const vi = active.work.beat?.variantIndex
          if (!st || !vi) return ''
          const tags = Object.entries(vi)
            .filter(([k, v]) => (k.startsWith(at.step + ':') || k.startsWith(st.id + ':')) && v > 0)
            .map(([k, v]) => `${k}=${v}`)
            .sort()
          return tags.length ? '\n' + tags.join(',') : ''
        })()
      : ''
  const prompt =
    tool.kind === 'steps'
      ? tool.steps[at.step]?.ask
      : tool.kind === 'cards'
        ? tool.cards[at.step]?.ask
        : tool.kind === 'canvas'
          ? tool.question?.ask
          : tool.kind === 'beat'
            ? (tool.stages[at.step]?.label ?? '') + beatVariantTag
            : undefined
  return taskHash(tool.title + '\n' + (prompt ?? ''))
}

function sameStep(a: StepAt, b: StepAt) {
  return a.thread === b.thread && a.board === b.board && a.step === b.step
}

export function noteHelp(
  data: Subject,
  at: StepAt,
  kind: 'hint' | 'walkthrough' | 'visual' | 'reference',
  opts?: { block?: string },
): Subject {
  // A sitting refuses every help record; the gate lives here so no app path can bypass it.
  if (!sittingAllows(data, kind).allowed) return data
  const current = data.pendingHelp && sameStep(data.pendingHelp, at) ? data.pendingHelp : { ...at, ...noHelp }
  const next =
    kind === 'hint'
      ? { ...current, hint: Math.min(3, current.hint + 1) }
      : {
          ...current,
          [kind]: true,
          // A lookup belongs to the answer field that read it, not the whole board.
          ...(kind === 'reference' && opts?.block ? { block: opts.block } : {}),
        }
  return { ...data, pendingHelp: next }
}

export function recordStep(
  data: Subject,
  at: StepAt,
  result: EvidenceRecord['result'],
  keyed: boolean,
  clock: Clock,
  slip?: SlipClass,
): Subject {
  if (!sittingAllows(data, 'evidence').allowed) return data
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
    ...(slip ? { slip } : {}),
    help: {
      hint: pending?.hint ?? 0,
      walkthrough: pending?.walkthrough ?? false,
      visual: pending?.visual ?? false,
      // Absent, rather than false, when no entry was read: older records keep their shape.
      // A reference scoped to a Beat block is recorded by recordBeatEvidence, never here.
      ...(pending?.reference && !pending.block ? { reference: true } : {}),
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

// Explicit per-block Beat evidence recording: never relies on the single shared pendingHelp slot,
// keys by the exact problem/variant prompt, and advances the path only when the entire Beat completes.
export function clearBoardPendingHelp(data: Subject, thread: string, board: number): Subject {
  if (!data.pendingHelp || data.pendingHelp.thread !== thread || data.pendingHelp.board !== board) return data
  return { ...data, pendingHelp: undefined }
}

// The 16-hex id a Beat problem's evidence and its key disputes share. Exported so a caller
// asks for the id instead of re-deriving it from a throwaway record.
export function evidenceTaskId(taskKey: string): string {
  return taskHash(taskKey)
}

export function recordBeatEvidence(
  data: Subject,
  at: StepAt,
  opts: {
    taskKey: string
    result: EvidenceRecord['result']
    keyed: boolean
    help: EvidenceRecord['help']
    beatComplete: boolean
    topicId?: string
    /** The Beat block this attempt belongs to, when the caller knows it. */
    block?: string
    /** A confidently diagnosed slip from the local checker. */
    slip?: SlipClass
    /**
     * A retention claim the caller has already checked: a clean key match on a fresh
     * variant a week after the item's last success. Never set from a recall prompt.
     */
    retention?: boolean
  },
  clock: Clock,
): Subject {
  if (!sittingAllows(data, 'evidence').allowed) return data
  const task = evidenceTaskId(opts.taskKey)
  const evidence = data.evidence ?? []
  // A corrected key supersedes the records made before it, so a reveal under the old key no
  // longer counts as having seen the new answer.
  const seen = effectiveEvidence(evidence, data.keyDisputes).some(
    (r) => r.task === task && (r.result === 'revealed' || r.help.revealed),
  )
  const pending =
    data.pendingHelp && data.pendingHelp.thread === at.thread && data.pendingHelp.board === at.board
      ? data.pendingHelp
      : undefined
  // A bank lookup counts only for the block whose answer field read it. Board-wide teacher help
  // (hint, walkthrough, visual) still covers every block of the Beat, as before.
  const pendingReference = !!pending?.reference && (!pending.block || pending.block === opts.block)
  const topicId = opts.topicId ?? boardOf(data, at)?.topicId
  const help: EvidenceRecord['help'] = {
    hint: Math.min(3, Math.max(0, opts.help.hint, pending?.hint ?? 0)),
    walkthrough: opts.help.walkthrough || !!pending?.walkthrough,
    visual: opts.help.visual || !!pending?.visual,
    // Absent, rather than false, when no entry was read: older records keep their shape.
    ...(opts.help.reference || pendingReference ? { reference: true } : {}),
    revealed: seen || opts.help.revealed || opts.result === 'revealed',
  }
  // Retention is decided on the final help, after pending help is merged: a hint or a
  // lookup the learner used on this attempt is still help, whatever the caller thought it
  // saw. A record therefore never carries retention and any help at once.
  const retained = !!opts.retention && helpKinds(help) === 0 && !help.revealed
  const record: EvidenceRecord = {
    id: clock.id(),
    thread: at.thread,
    at: clock.now,
    day: clock.day,
    ...(topicId ? { topicId } : {}),
    board: at.board,
    step: Math.min(30, Math.max(0, at.step)),
    task,
    result: opts.result,
    keyed: opts.keyed,
    ...(opts.slip ? { slip: opts.slip } : {}),
    help,
    // Only a caller that served a fresh variant and found the item's last success a week
    // old sets this, and only when the merged help leaves it clean. A recall prompt has no
    // fresh variant, so it never can.
    ...(retained ? { retention: true } : {}),
  }
  const solved = opts.result === 'match' || opts.result === 'continue'
  // A scoped reference is spent by the attempt it belongs to; other teacher help on the
  // board (hint, walkthrough, visual) still covers the rest of the Beat.
  const spentReference = solved && !!pending?.reference && !!pending.block && pending.block === opts.block
  const withoutReference = () => {
    if (!pending) return undefined
    const rest = { ...pending }
    delete rest.reference
    delete rest.block
    return rest
  }
  const next: Subject = {
    ...data,
    evidence: [...evidence, record].slice(-maxEvidence),
    // Keep teacher help active across all blocks of a Beat until the whole Beat completes (or a fresh variant resets it).
    pendingHelp: solved && opts.beatComplete && pending ? undefined : spentReference ? withoutReference() : data.pendingHelp,
  }
  if (!solved || !opts.beatComplete) return next
  return topicId && topicId === data.journey?.next ? advancePath(next, clock.now) : next
}

// Move to the next path step that still needs work. Never asks the teacher.
export function advancePath(data: Subject, now: number): Subject {
  const journey = data.journey
  if (!journey) return data
  const progress = stepProgress(effectiveEvidence(data.evidence ?? [], data.keyDisputes), now)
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
  const guarded = guardedUndo('overview', overview, restore('overview', data.overview))
  return {
    data: { ...data, overview },
    saved: { kind: 'overview', label: 'Saved to overview', ...guarded },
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
  const guarded = guardedUndo('struggles', struggles, restore('struggles', data.struggles))
  return {
    data: { ...data, struggles },
    saved: { kind: 'struggle', label: 'Saved to watch for', ...guarded },
  }
}

export function parkStep(data: Subject, at: StepAt, request: ParkRequest, clock: Clock) {
  const permission = sittingAllows(data, 'park')
  if (!permission.allowed) return { data, parkId: '', reason: permission.refusal }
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

// A learner's claim that the key is wrong freezes that task's evidence until it is settled.
// The learner opens or withdraws it; only a teacher's changed key can say it was corrected.
// It never edits or deletes the records.
export type KeyDisputeOutcome = NonNullable<KeyDispute['resolution']>['outcome']
export type KeyDisputeBy = NonNullable<KeyDispute['resolution']>['by']

// Undo changes only the one dispute entry this change made, so undoing one problem's
// dispute can never delete another's. Once that claim has been settled, Undo does nothing
// and says so: it must never un-correct a key or un-say a standing one.
function undoOpenDispute(
  id: string,
  before: { absent: boolean; evicted?: { index: number; entry: KeyDispute } },
): { undo: (data: Subject) => Subject; refusal: (data: Subject) => KeyDisputeRefusal | undefined } {
  const refusal = (data: Subject): KeyDisputeRefusal | undefined =>
    (data.keyDisputes ?? []).some((d) => d.id === id && !!d.resolution)
      ? 'That dispute is already settled.'
      : undefined
  return {
    refusal,
    undo: (data) => {
      if (refusal(data)) return data
      const live = (data.keyDisputes ?? []).filter((d) => d.id !== id)
      const evicted = before.evicted
      if (evicted && !live.some((d) => d.id === evicted.entry.id))
        live.splice(Math.min(evicted.index, live.length), 0, evicted.entry)
      // Restore the field's absence as undefined, never by omitting it: callers merge the result.
      if (!live.length && before.absent) return { ...data, keyDisputes: undefined }
      return { ...data, keyDisputes: live }
    },
  }
}

function undoResolveDispute(id: string, resolution: NonNullable<KeyDispute['resolution']>) {
  return (data: Subject): Subject => ({
    ...data,
    keyDisputes: (data.keyDisputes ?? []).map((d) => {
      if (d.id !== id || d.resolution?.at !== resolution.at || d.resolution.outcome !== resolution.outcome) return d
      const { resolution: _settled, ...open } = d
      return open
    }),
  })
}

export function openKeyDispute(data: Subject, task: string, note: string | undefined, clock: Clock): KeyDisputeResult {
  // A dispute freezes that task's records, so it cannot change seen-answer evidence mid-sitting.
  const permission = sittingAllows(data, 'evidence')
  if (!permission.allowed) return { data, reason: permission.refusal }
  // Only evidenceTaskId makes a task id; anything else is not a problem that can be frozen.
  if (!/^[0-9a-f]{16}$/.test(task)) return { data }
  let disputes = data.keyDisputes ?? []
  if (disputes.some((d) => d.task === task && !d.resolution)) return { data, reason: 'That task is already in dispute.' }
  let evidence = data.evidence
  let evicted: { index: number; entry: KeyDispute } | undefined
  if (disputes.length >= maxKeyDisputes) {
    // Never drop a freeze to make room. The oldest standing key goes first; when every entry is
    // a correction, the oldest correction goes and the records it superseded go with it. Those
    // records were graded by a wrong key and are already excluded, so no derived result changes.
    const oldest = (outcome: KeyDisputeOutcome) => {
      let index = -1
      disputes.forEach((d, i) => {
        if (d.resolution?.outcome !== outcome) return
        if (index < 0 || d.resolution.at < disputes[index]!.resolution!.at) index = i
      })
      return index
    }
    let gone = oldest('key-stands')
    if (gone < 0) gone = oldest('key-corrected')
    if (gone < 0) return { data, reason: 'No room for another dispute while open ones are kept.' }
    const entry = disputes[gone]!
    evicted = { index: gone, entry }
    disputes = disputes.filter((_, i) => i !== gone)
    if (entry.resolution?.outcome === 'key-corrected') {
      const cutoff = entry.resolution.at
      evidence = (evidence ?? []).filter((r) => !(r.task === entry.task && r.at <= cutoff))
    }
  }
  const text = note?.trim()
  const dispute: KeyDispute = {
    id: clock.id(),
    task,
    at: clock.now,
    day: clock.day,
    ...(text ? { note: text.slice(0, 300) } : {}),
  }
  const undo = undoOpenDispute(dispute.id, { absent: data.keyDisputes === undefined, ...(evicted ? { evicted } : {}) })
  return {
    data: { ...data, evidence, keyDisputes: [...disputes, dispute] },
    saved: {
      kind: 'dispute',
      label: 'Key dispute opened',
      undo: undo.undo,
      refusal: undo.refusal,
    },
  }
}

export function resolveKeyDispute(
  data: Subject,
  disputeId: string,
  outcome: KeyDisputeOutcome,
  by: KeyDisputeBy,
  clock: Clock,
): KeyDisputeResult {
  // The learner has no new key, so a learner can only withdraw the claim.
  if (outcome === 'key-corrected' && by !== 'teacher') {
    return { data, reason: 'Only a changed key from the teacher corrects a dispute.' }
  }
  const disputes = data.keyDisputes
  if (!disputes?.some((d) => d.id === disputeId && !d.resolution)) {
    return { data, reason: 'That dispute is already settled.' }
  }
  const resolution = { at: clock.now, by, outcome }
  return {
    data: {
      ...data,
      keyDisputes: disputes.map((d) => (d.id === disputeId && !d.resolution ? { ...d, resolution } : d)),
    },
    saved: {
      kind: 'dispute',
      label: outcome === 'key-corrected' ? 'Key corrected' : 'Key stands',
      undo: undoResolveDispute(disputeId, resolution),
    },
  }
}

// What defines a keyed block's answer. A teacher update settles a dispute only when this
// changes: a different prompt alone leaves the same key standing.
function keySpec(block: BeatBlock): string | undefined {
  if (block.kind === 'checkpoint')
    return JSON.stringify([
      block.answerExpr ?? null,
      block.check ?? null,
      (block.variants ?? []).map((v) => v.answerExpr ?? null),
    ])
  if (block.kind === 'classify') return JSON.stringify(block.items.map((item) => [item.id, item.category]))
  if (block.kind === 'spot-error') return String(block.errorLine)
  return undefined
}

// The prompt the record was made under, including a fresh variant's.
function blockPrompt(block: BeatBlock, variant: number): string {
  if (block.kind === 'checkpoint' && variant > 0) {
    const fresh = block.variants?.[variant - 1]
    if (fresh) return fresh.prompt
  }
  return 'prompt' in block ? block.prompt : ''
}

type CorrectedKeys = { data: Subject; corrected: KeyDispute[]; undo: (data: Subject) => Subject }

// A teacher update replaces a Beat block in place. When the keyed answer at that same stage
// and position is now different, the open dispute on it is settled as corrected by the teacher,
// and the caller's update has already cleared that block's work so it can be answered again.
// An update that leaves the key as it was settles nothing.
export function settleCorrectedKeys(
  data: Subject,
  before: { tool: Beat; work: Work },
  after: { tool: Beat },
  clock: Clock,
): CorrectedKeys | undefined {
  const open = (data.keyDisputes ?? []).filter((d) => !d.resolution)
  if (!open.length) return undefined
  const corrected: KeyDispute[] = []
  const settledIds = new Set<string>()
  before.tool.stages.forEach((stage, s) => {
    const replacement = after.tool.stages[s]
    if (!replacement) return
    stage.blocks.forEach((block, b) => {
      const spec = keySpec(block)
      const nextBlock = replacement.blocks[b]
      if (!spec || !nextBlock) return
      // The key must have changed. A different prompt alone keeps the same key standing.
      if (keySpec(nextBlock) === spec) return
      const variant = before.work.beat?.variantIndex?.[beatBlockKey(s, b)] ?? 0
      const task = evidenceTaskId(beatTaskKey(before.tool, s, b, blockPrompt(block, variant)))
      // The prompt may change the task id, so match the old task the block was disputed under.
      for (const dispute of open) {
        if (dispute.task !== task || settledIds.has(dispute.id)) continue
        settledIds.add(dispute.id)
        corrected.push({ ...dispute, resolution: { at: clock.now, by: 'teacher', outcome: 'key-corrected' } })
      }
    })
  })
  if (!corrected.length) return undefined
  const byId = new Map(corrected.map((d) => [d.id, d]))
  return {
    data: { ...data, keyDisputes: (data.keyDisputes ?? []).map((d) => byId.get(d.id) ?? d) },
    corrected,
    // Undo reopens only the disputes this update corrected.
    undo: (live: Subject) => ({
      ...live,
      keyDisputes: (live.keyDisputes ?? []).map((d) => {
        const was = byId.get(d.id)?.resolution?.at
        if (was === undefined || d.resolution?.at !== was) return d
        const { resolution: _settled, ...openClaim } = d
        return openClaim
      }),
    }),
  }
}

// Today and the path view share one vocabulary for what the evidence says about a step.
export type { PathLevel } from '../learning'

// What the evidence says about each path step, for the learner's own view. A step whose
// latest clean success was a retention one keeps its independence and takes the retention
// label: still independent, shown as "Independent again after 7 days".
export function pathLevels(data: Subject, now: number): Map<string, PathLevel> {
  const progress = stepProgress(effectiveEvidence(data.evidence ?? [], data.keyDisputes), now)
  const parked = new Set((data.parked ?? []).map((p) => p.topicId).filter(Boolean))
  return new Map<string, PathLevel>(
    guidance(data).steps.map((s): [string, PathLevel] => {
      const level: PathLevel = parked.has(s.id) ? 'parked' : (progress.get(s.id)?.level ?? 'not checked')
      return [s.id, level === 'independent' && progress.get(s.id)?.retained ? 'retained' : level]
    }),
  )
}

export function stuckAt(data: Subject) {
  const at = stepAt(data)
  return !!at && isStuck(effectiveEvidence(data.evidence ?? [], data.keyDisputes), at)
}

function describeHelp(record: EvidenceRecord) {
  const { help } = record
  const parts: string[] = []
  if (help.hint) parts.push(help.hint === 1 ? 'a hint' : help.hint + ' hints')
  if (help.walkthrough) parts.push('a walkthrough')
  if (help.visual) parts.push('a visual')
  if (help.reference) parts.push('a reference lookup')
  if (help.revealed || record.result === 'revealed') parts.push('seeing the answer')
  if (!parts.length && record.result === 'parked') parts.push('setting it aside')
  return parts.join(' and ')
}

// The teacher bubble's own nudge for the board in front of the learner: the last attempt on
// this topic took help, and it was not today. Today (app/today.ts) is this rule grown into the
// card's whole ranking; it supersedes the bubble while an empty desk shows the card.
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
