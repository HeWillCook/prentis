import type { EvidenceRecord, ProfilePatch, Share, Subject, TeacherReply } from '../contracts'
import { acceptPlan, changeMain, finishLesson, guidance, mainThread, revertPath } from './guidance'
import {
  advancePath,
  applyOverview,
  applyStruggles,
  noteHelp,
  parkStep,
  recordStep,
  type Clock,
  type SavedChange,
  type StepAt,
} from './memory'
import { holdBackSpoilers } from './spoilers'
import { ensureWorkspace } from './workspace'
import { applyWorkspaceTurn, type WorkspaceTurnResult } from './workspaceTurn'

type Focus = { submission?: string; keyMatches?: boolean; request?: string; moduleId?: string }

function readFocus(share: Share): Focus {
  try {
    const focus = JSON.parse(share.focus)
    return focus && typeof focus === 'object' ? focus : {}
  } catch {
    return {}
  }
}

function withLastEntry(data: Subject, patch: Partial<Subject['threads'][number]['entries'][number]>) {
  const thread = mainThread(data)
  const last = thread.entries.length - 1
  return changeMain(data, { entries: thread.entries.map((e, i) => (i === last ? { ...e, ...patch } : e)) })
}

// Everything the app does with one teacher reply, against the step that was
// sent, not wherever the learner is now: hold back answers, append the reply,
// record evidence, then apply what the teacher saved.
export function finishTurn(
  sent: Subject,
  live: Subject,
  reply: TeacherReply,
  share: Share,
  clock: Clock,
): {
  data: Subject
  reply: TeacherReply
  saved: SavedChange[]
  profile?: ProfilePatch
  workspaceResult?: Omit<WorkspaceTurnResult, 'data' | 'saved'>
} {
  const original = mainThread(sent)
  const board = original.entries[original.current]
  const at: StepAt | undefined = board?.tool
    ? { thread: original.id, board: original.current, step: board.work.index }
    : undefined
  const focus = readFocus(share)
  const targetModule = focus.moduleId
    ? ensureWorkspace(sent).modules.find((m) => m.id === focus.moduleId)
    : undefined
  const spoilerBoard =
    targetModule?.kind === 'activity'
      ? { tool: targetModule.tool, work: targetModule.work }
      : board?.tool
        ? { tool: board.tool, work: board.work }
        : undefined
  // Feedback on a submitted step may name that step's value, unless the key
  // says the learner hasn't reached it yet. Help requests never may.
  const checkpointStep =
    share.check && !focus.request && focus.keyMatches !== false
      ? targetModule?.kind === 'activity'
        ? targetModule.work.index
        : at?.step
      : undefined
  // A checkpoint never replaces the board, so its feedback is checked against the open board.
  const checked = holdBackSpoilers(
    share.check ? { ...reply, tool: undefined } : reply,
    spoilerBoard,
    checkpointStep,
  )
  const held = { ...checked, reply: share.check && reply.tool ? { ...checked.reply, tool: reply.tool } : checked.reply }
  let data = finishLesson(sent, live, held.reply, share)
  const saved: SavedChange[] = []

  if (share.check && at) {
    if (focus.request === 'hint') data = noteHelp(data, at, 'hint')
    else if (focus.request === 'walkthrough') data = noteHelp(data, at, 'walkthrough')
    else if (focus.submission === 'exercise') {
      // A local key match is recorded when it happens; only a miss or the
      // teacher's judgement of an unkeyed step arrives here.
      const result: EvidenceRecord['result'] | undefined =
        focus.keyMatches === false
          ? 'mismatch'
          : focus.keyMatches === undefined && (reply.move === 'continue' || reply.move === 'retry')
            ? reply.move
            : undefined
      if (result) data = recordStep(data, at, result, focus.keyMatches === false, clock)
    }
  }

  const entry = mainThread(data).entries.at(-1)
  const visual = entry?.help?.action.kind
  if (at && (visual === 'demonstrate' || visual === 'compare')) data = noteHelp(data, at, 'visual')

  if (reply.park && at) {
    const parked = parkStep(data, at, reply.park, clock)
    data = withLastEntry(parked.data, { parkId: parked.parkId })
    const topicId = board?.topicId
    if (topicId && data.journey?.next === topicId) data = advancePath(data, clock.now)
    const topic = guidance(sent).steps.find((s) => s.id === topicId)?.topic ?? board!.tool!.title
    saved.push({ kind: 'park', label: 'Come back to: ' + topic })
  }

  // Moving on is the point of a park or a requested next exercise, so it takes
  // the board even after misses, unless the learner moved during the request.
  const last = mainThread(data).entries.length - 1
  const fresh = mainThread(data).entries[last]
  if (
    (reply.park || focus.request === 'next' || focus.request === 'recall') &&
    fresh?.tool &&
    !fresh.plan &&
    !fresh.sentWork &&
    mainThread(data).current !== last
  )
    data = changeMain(data, { current: last, activeHelp: undefined })

  if (reply.overview) {
    const result = applyOverview(data, reply.overview)
    data = result.data
    if (result.saved) saved.push(result.saved)
  }
  if (reply.struggle) {
    const result = applyStruggles(data, reply.struggle, clock)
    data = result.data
    if (result.saved) saved.push(result.saved)
  }

  if (guidance(live).phase === 'learning') {
    const index = mainThread(data).entries.length - 1
    const placed = mainThread(data).entries[index]
    if (placed?.plan && placed.tool) {
      const before = { journey: data.journey, topics: data.topics, goal: data.goal }
      const { current, activeHelp } = mainThread(data)
      const accepted = acceptPlan(data, index)
      if (accepted !== data) {
        // The path changes either way; the board only if the learner stayed put.
        data = placed.sentWork ? changeMain(accepted, { current, activeHelp }) : accepted
        saved.push({ kind: 'path', label: 'Path updated', undo: (d) => revertPath(d, before, index) })
      }
    } else if (reply.pathStep && data.journey && placed?.tool) {
      const name = reply.pathStep.toLowerCase()
      const step = data.journey.steps.find((s) => s.id === reply.pathStep || s.topic.toLowerCase() === name)
      if (step) {
        data = { ...data, journey: { ...data.journey, next: step.id } }
        data = withLastEntry(data, { topicId: step.id })
      }
    }
  }

  let workspaceResult: Omit<WorkspaceTurnResult, 'data' | 'saved'> | undefined
  if (
    live.workspace ||
    sent.workspace ||
    focus.moduleId ||
    held.reply.reference ||
    held.reply.document ||
    held.reply.updateModule ||
    held.reply.anchor
  ) {
    const landed = mainThread(data).entries.at(-1)
    const wsTurn = applyWorkspaceTurn(
      data,
      held.reply,
      share,
      clock,
      focus.moduleId,
      share.check ?? mainThread(sent).draft,
      landed?.parkId,
    )
    data = wsTurn.data
    saved.push(...wsTurn.saved)
    workspaceResult = {
      spawned: wsTurn.spawned,
      updatedModuleId: wsTurn.updatedModuleId,
      anchored: wsTurn.anchored,
    }
  }

  return {
    data,
    reply: held.reply,
    saved,
    ...(reply.profile ? { profile: reply.profile } : {}),
    ...(workspaceResult ? { workspaceResult } : {}),
  }
}
