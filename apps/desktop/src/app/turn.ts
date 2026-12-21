import type { BankSource, EvidenceRecord, ModuleUpdate, ProfilePatch, Share, Subject, TeacherReply } from '../contracts'
import type { BankCandidateDraft, BankCandidates, TeacherOutput } from '../agent'
import { maxBankCandidates } from '../agent'
import { sittingAllows } from '../learning'
import { proposeBankEntries, type BankProposal } from './bank'
import { acceptPlan, changeMain, finishLesson, guidance, mainThread, revertPath } from './guidance'
import {
  advancePath,
  applyOverview,
  applyStruggles,
  noteHelp,
  parkStep,
  recordBeatEvidence,
  recordStep,
  type Clock,
  type SavedChange,
  type StepAt,
  stepAt,
} from './memory'
import { beatBlockHelp, beatTaskKey, foldIntoBeat, isBeatComplete } from './beat'
import { holdBackSpoilers } from './spoilers'
import { guardedUndo } from './change'
import { ensureWorkspace } from './workspace'
import { applyWorkspaceTurn, type WorkspaceTurnResult } from './workspaceTurn'

type Focus = {
  submission?: string
  keyMatches?: boolean
  answered?: boolean
  request?: string
  moduleId?: string
  beatBlockKey?: string
  beatKeyed?: boolean
}

function keepActivity(update: ModuleUpdate): ModuleUpdate {
  const { tool: _tool, walkthrough: _walkthrough, blocks: _blocks, ...rest } = update
  return rest
}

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
function foldReplyIntoBeat(reply: TeacherReply): TeacherReply {
  if (reply.tool?.kind !== 'beat' || !(reply.walkthrough || reply.reference)) return reply
  const folded = foldIntoBeat(reply.tool, { walkthrough: reply.walkthrough, reference: reply.reference })
  const { walkthrough, reference, ...rest } = reply
  return {
    ...rest,
    tool: folded.tool,
    ...(walkthrough && !folded.walkthrough ? { walkthrough } : {}),
    ...(reference && !folded.reference ? { reference } : {}),
  }
}

// A proposal names the upload it came from only when its label exactly names one of the
// subject's uploads, it cites a page, and that page lies on the upload. A page past the
// last one is the teacher's own account of the source, labelled the same, so an upload
// never claims a page it does not have.
function bankSource(data: Subject, source: BankCandidateDraft['source']): BankSource {
  if (source?.page !== undefined) {
    const upload = data.sources.find((item) => item.name === source.label)
    if (upload && (upload.count === undefined || source.page <= upload.count))
      return { kind: 'upload', label: source.label, uploadId: upload.id, page: source.page }
  }
  return { kind: 'teacher', label: source?.label ?? 'From the teacher' }
}

// One chip says exactly what a turn did to the bank: what went in unverified, what was
// already there, and what was left out. The verify queue lands separately, so the wording
// states the fact rather than promising a check.
function bankLabel(added: number, proposed: BankProposal, bank: BankCandidates): string {
  const parts = [added ? `Bank: ${added} added, not yet kept` : 'Bank: nothing added']
  if (proposed.repeats) parts.push(`${proposed.repeats} already there`)
  if (proposed.duplicates) parts.push(`${proposed.duplicates} already in your bank`)
  if (bank.dropped) parts.push(`${bank.dropped} left out`)
  if (bank.overCap) parts.push(`${bank.overCap} over the ${maxBankCandidates}-per-turn limit`)
  if (proposed.invalid) parts.push(`${proposed.invalid} not a complete entry`)
  if (proposed.overCap) parts.push(`${proposed.overCap} over the 2,000-entry limit`)
  return parts.join(' · ')
}

export function finishTurn(
  sent: Subject,
  live: Subject,
  output: TeacherOutput,
  share: Share,
  clock: Clock,
): {
  data: Subject
  reply: TeacherReply
  saved: SavedChange[]
  profile?: ProfilePatch
  workspaceResult?: Omit<WorkspaceTurnResult, 'data' | 'saved'>
  reason?: string
} {
  // While a sitting is active the teacher cannot be reached: apply nothing, record nothing,
  // and say why so the learner's message is kept rather than silently dropped.
  const permission = sittingAllows(live, 'teacher-check')
  if (!permission.allowed) return { data: live, reply: { text: '' }, saved: [], reason: permission.refusal }
  // Bank proposals travel beside the reply, never inside its conversation entry: what
  // the teacher proposes is data for the bank, and only the bank's own change is saved.
  const { bank, ...reply } = output
  const original = mainThread(sent)
  const board = original.entries[original.current]
  const focus = readFocus(share)
  const targetModule = focus.moduleId
    ? ensureWorkspace(sent).modules.find((m) => m.id === focus.moduleId)
    : undefined
  // Help and evidence belong to the activity the learner asked from; one with no entry has none.
  const at: StepAt | undefined = targetModule?.kind === 'activity' ? stepAt(sent, targetModule) : stepAt(sent)
  // A park or a demonstration asked from a tile with no step of its own (a demo
  // or compare tile) still belongs to the board, as it did before tiles.
  // A reopened saved copy is practice: help asked there never lands on the lesson's board.
  const boardAt = targetModule?.savedId ? at : (at ?? stepAt(sent))
  const atEntry = boardAt ? original.entries[boardAt.board] : undefined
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
  // Checking an answer also never swaps the activity being checked; a question asked in a tile may.
  const answerCheck = !!share.check && focus.submission === 'exercise' && !!reply.updateModule
  const checked = holdBackSpoilers(
    share.check
      ? { ...reply, tool: undefined, ...(answerCheck ? { updateModule: keepActivity(reply.updateModule!) } : {}) }
      : reply,
    spoilerBoard,
    checkpointStep,
  )
  const kept = { ...checked, reply: share.check && reply.tool ? { ...checked.reply, tool: reply.tool } : checked.reply }
  // A new Beat holds its own teaching: a walkthrough or sheet sent with it becomes part of it,
  // so the thread entry and the tile carry the same Beat and nothing explanatory opens beside it.
  const held = share.check ? kept : { ...kept, reply: foldReplyIntoBeat(kept.reply) }
  let data = finishLesson(sent, live, held.reply, share)
  const saved: SavedChange[] = []

  if (share.check && at) {
    if (focus.request === 'hint') data = noteHelp(data, at, 'hint')
    else if (focus.request === 'walkthrough') data = noteHelp(data, at, 'walkthrough')
    else if (
      focus.submission === 'exercise' &&
      focus.answered !== false &&
      targetModule?.kind === 'activity' &&
      targetModule.tool.kind === 'beat' &&
      focus.beatBlockKey
    ) {
      // Unkeyed Beat checkpoints record the teacher's continue/retry verdict; keyed Beat checkpoints
      // already recorded local evidence on Check and never let the teacher override the local key.
      if (focus.beatKeyed === false && (reply.move === 'continue' || reply.move === 'retry')) {
        const [sStr, bStr] = focus.beatBlockKey.split(':')
        const sIdx = Number(sStr)
        const bIdx = Number(bStr)
        const stage = Number.isInteger(sIdx) ? targetModule.tool.stages[sIdx] : undefined
        const blk = Number.isInteger(bIdx) ? stage?.blocks[bIdx] : undefined
        if (blk?.kind === 'checkpoint') {
          const bw = targetModule.work.beat ?? { stage: sIdx }
          const vIdx = bw.variantIndex?.[focus.beatBlockKey] ?? 0
          const activePrompt = (vIdx > 0 ? blk.variants?.[vIdx - 1]?.prompt : undefined) ?? blk.prompt
          const nextBeat =
            reply.move === 'continue'
              ? { ...bw, completed: { ...(bw.completed ?? {}), [focus.beatBlockKey]: 'assisted' as const } }
              : bw
          data = recordBeatEvidence(
            data,
            { ...at, step: sIdx },
            {
              taskKey: beatTaskKey(targetModule.tool, sIdx, bIdx, activePrompt),
              result: reply.move,
              keyed: false,
              help: beatBlockHelp(bw, focus.beatBlockKey),
              beatComplete: reply.move === 'continue' && isBeatComplete(targetModule.tool, nextBeat),
              topicId: targetModule.topicId,
            },
            clock,
          )
        }
      }
    } else if (focus.submission === 'exercise' && focus.answered !== false) {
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
  const visual = entry?.help?.action.kind ?? held.reply.explanation?.kind
  if (boardAt && (visual === 'demonstrate' || visual === 'compare')) data = noteHelp(data, boardAt, 'visual')
  if (boardAt && kept.reply.walkthrough) data = noteHelp(data, boardAt, 'walkthrough')

  if (reply.park && boardAt) {
    const parked = parkStep(data, boardAt, reply.park, clock)
    data = withLastEntry(parked.data, { parkId: parked.parkId })
    const topicId = atEntry?.topicId
    if (topicId && data.journey?.next === topicId) data = advancePath(data, clock.now)
    const topic = guidance(sent).steps.find((s) => s.id === topicId)?.topic ?? atEntry!.tool!.title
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

  // The teacher proposes; the learner confirms later. Every entry the bank keeps is
  // unverified, and Undo removes exactly the entries this turn proposed. A hint or check
  // reply never proposes: what it says is about work already on the desk.
  if (bank && !share.check) {
    const proposed = proposeBankEntries(
      data,
      bank.candidates.map((candidate) => ({
        ...candidate,
        source: bankSource(data, candidate.source),
        by: 'teacher' as const,
      })),
      clock,
    )
    data = proposed.data
    // One chip, and it says what was left out as plainly as what went in.
    const label = bankLabel(proposed.added, proposed, bank)
    saved.push(proposed.saved ? { ...proposed.saved, label } : { kind: 'bank', label })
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
        const guarded = guardedUndo(
          'path',
          { journey: data.journey, topics: data.topics, goal: data.goal },
          (d) => revertPath(d, before, index),
        )
        saved.push({ kind: 'path', label: 'Path updated', ...guarded })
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
