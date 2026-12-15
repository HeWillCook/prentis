import { workMatchesTool, type AnchorTarget, type ModuleNote, type Share, type Subject, type TeacherReply } from '../contracts'
import { sittingAllows } from '../learning'
import { touchBeatWork } from './beat'
import { changeMain, mainThread } from './guidance'
import type { Clock, SavedChange } from './memory'
import { guardedUndo } from './change'
import { settleCorrectedKeys } from './memory'
import { addChatMessage } from './moduleChat'
import {
  addModule,
  addModuleNote,
  applyModuleUpdate,
  createActivityModule,
  createReferenceModule,
  createWalkthroughModule,
  ensureWorkspace,
  isVisualCompanion,
  moduleTargets,
  openDocumentSource,
  openModule,
  resolveDocumentSource,
  setModuleIntro,
  setWorkspaceStatus,
  updateModuleWork,
  withWorkspace,
} from './workspace'

export type WorkspaceTurnResult = {
  data: Subject
  spawned: string[]
  updatedModuleId?: string
  anchored?: { moduleId: string; noteId: string; target?: AnchorTarget; mark?: number }
  saved: SavedChange[]
  reason?: string
}

export function applyWorkspaceTurn(
  data: Subject,
  reply: TeacherReply,
  share: Share,
  clock: Clock,
  targetModuleId?: string,
  question?: string,
  parkId?: string,
): WorkspaceTurnResult {
  const permission = sittingAllows(data, 'teacher-check')
  if (!permission.allowed) return { data, spawned: [], saved: [], reason: permission.refusal }
  const thread = mainThread(data)
  const landed = thread.entries.length - 1
  const entry = thread.entries[landed]
  const topicId = entry?.topicId
  const spawned: string[] = []
  // Cards created closed (in History): tagged like any other, but they never arrive on the desk.
  const waiting: string[] = []
  const saved: SavedChange[] = []
  let next = data
  let updatedModuleId: string | undefined
  let anchored: WorkspaceTurnResult['anchored']

  // 1. In-place module modification (preserves tile slot and unrelated state, with Undo).
  // The teacher may change any tile the learner asks about, from the chat or from inside a tile.
  if (reply.updateModule) {
    const patch = reply.updateModule
    const beforeModule = ensureWorkspace(next).modules.find((m) => m.id === patch.moduleId)
    const res = applyModuleUpdate(next, patch)
    if (res.updated) {
      next = res.data
      updatedModuleId = patch.moduleId
      const updatedModule = ensureWorkspace(next).modules.find((m) => m.id === updatedModuleId)
      const beforeTool = beforeModule?.kind === 'activity' ? beforeModule.tool : undefined
      const afterTool = updatedModule?.kind === 'activity' ? updatedModule.tool : undefined
      // Only a changed key settles a claim as corrected. The update has already cleared the
      // replaced block's work, so the learner can answer again under the new key. Both live in
      // this one saved change, and its Undo puts the key and the claim back together.
      const corrected =
        beforeTool?.kind === 'beat' && afterTool?.kind === 'beat' && beforeModule?.kind === 'activity'
          ? settleCorrectedKeys(next, { tool: beforeTool, work: beforeModule.work }, { tool: afterTool }, clock)
          : undefined
      if (corrected) next = corrected.data
      const title = updatedModule?.title ?? 'module'
      const undo = res.undo
      if (undo) {
        const changeUndo = corrected ? (live: Subject) => corrected.undo(undo(live)) : undo
        const guarded = guardedUndo('module:' + patch.moduleId, updatedModule, changeUndo)
        saved.push({
          kind: 'module',
          label: corrected ? 'Key corrected in ' + title : 'Updated ' + title,
          ...guarded,
        })
      }
    }
  }

  // A new primary Beat holds its own teaching (see foldIntoBeat). Anything sent with it that
  // did not fit inside waits closed in History rather than opening beside it.
  const toolSpawns = !share.check && !!reply.tool && (!reply.plan || !entry?.plan || data.journey?.accepted === landed)
  const beside = toolSpawns && reply.tool?.kind === 'beat' ? { open: false } : {}

  // 2. Reference sheet tile (or standalone insight promoted onto the workspace so info never hides).
  const refSheet =
    reply.reference ??
    (reply.insight &&
    !reply.tool &&
    !reply.walkthrough &&
    !reply.document &&
    !reply.updateModule &&
    !reply.explanation
      ? { title: reply.insight.title, sections: [{ id: 's1', body: reply.insight.body }] }
      : undefined)
  if (refSheet) {
    const id = `ref-${landed}-${clock.now}`
    next = addModule(next, { ...createReferenceModule(id, refSheet, clock.now, share.refs, 'agent', topicId), ...beside })
    spawned.push(id)
    if ('open' in beside) waiting.push(id)
  }

  // 3. Registered PDF / file document tile (strictly limited to subject.sources).
  if (reply.document) {
    const source = resolveDocumentSource(next, reply.document)
    if (source) {
      const opened = openDocumentSource(next, source, reply.document.page ?? 1, clock.now)
      next = opened.data
      spawned.push(opened.moduleId)
    }
  }

  // When a walkthrough arrives alongside a visual tool or demonstration (not a Beat), keep them
  // together inside one card so the graphic gets full room instead of splitting the desk in two.
  const pairDemoWithWalk =
    !!reply.walkthrough &&
    !('open' in beside) &&
    reply.explanation?.kind === 'demonstrate' &&
    isVisualCompanion(reply.explanation.tool)
  const pairToolWithWalk =
    !!reply.walkthrough &&
    !pairDemoWithWalk &&
    !('open' in beside) &&
    toolSpawns &&
    !!reply.tool &&
    isVisualCompanion(reply.tool)

  // 4. Interactive activity tile (added alongside existing tiles, never closing them).
  // A checkpoint may give feedback, a walkthrough, or an example, never spawn a replacement tool.
  if (toolSpawns && reply.tool && !pairToolWithWalk) {
    const id = `act-${landed}-${clock.now}`
    const role = reply.tool.kind === 'beat' ? ('primary' as const) : undefined
    next = addModule(
      next,
      createActivityModule(id, reply.tool, clock.now, share.refs, 'agent', topicId, landed, role ? { role } : undefined),
    )
    spawned.push(id)
  }

  // 5. Walkthrough tile (independent of step navigation on other tiles; holds paired visual if any).
  if (reply.walkthrough) {
    const id = `walk-${landed}-${clock.now}`
    let extra: Parameters<typeof createWalkthroughModule>[7]
    if (pairDemoWithWalk && reply.explanation?.kind === 'demonstrate') {
      const wsBefore = ensureWorkspace(next)
      const originMod =
        (targetModuleId ? wsBefore.modules.find((m) => m.id === targetModuleId) : undefined) ??
        wsBefore.modules.find((m) => m.open && !m.minimized && (m.role === 'primary' || (m.kind === 'activity' && m.tool.kind === 'beat')))
      const rawOriginLabel =
        originMod?.kind === 'activity' && originMod.tool.kind === 'beat'
          ? `From Stage ${(originMod.work.beat?.stage ?? 0) + 1}`
          : originMod
            ? `From ${originMod.title}`
            : 'Temporary example'
      extra = {
        companion: reply.explanation.tool,
        role: 'detour',
        ...(originMod ? { originModuleId: originMod.id } : {}),
        originLabel: rawOriginLabel.slice(0, 280),
      }
    } else if (pairToolWithWalk && reply.tool) {
      extra = { companion: reply.tool }
    }
    next = addModule(next, {
      ...createWalkthroughModule(id, reply.walkthrough, clock.now, share.refs, 'agent', topicId, landed, extra),
      ...beside,
    })
    spawned.push(id)
    if ('open' in beside) waiting.push(id)
  }

  // 6. Visual demonstration or comparison tile (independent of step navigation on other tiles).
  if (reply.explanation?.kind === 'demonstrate' && !pairDemoWithWalk) {
    const id = `demo-${landed}-${clock.now}`
    const tool = reply.explanation.tool
    const title = reply.explanation.label || tool.title
    const wsBefore = ensureWorkspace(next)
    const originMod =
      (targetModuleId ? wsBefore.modules.find((m) => m.id === targetModuleId) : undefined) ??
      wsBefore.modules.find((m) => m.open && !m.minimized && (m.role === 'primary' || (m.kind === 'activity' && m.tool.kind === 'beat')))
    const rawOriginLabel =
      originMod?.kind === 'activity' && originMod.tool.kind === 'beat'
        ? `From Stage ${(originMod.work.beat?.stage ?? 0) + 1}`
        : originMod
          ? `From ${originMod.title}`
          : 'Temporary example'
    const originLabel = rawOriginLabel.slice(0, 280)
    const mod = {
      ...createActivityModule(id, tool, clock.now, share.refs, 'agent', topicId, landed, {
        role: 'detour',
        ...(originMod ? { originModuleId: originMod.id } : {}),
        originLabel,
      }),
      title,
      ...beside,
    }
    next = addModule(next, mod)
    spawned.push(id)
    if ('open' in beside) waiting.push(id)
  } else if (reply.explanation?.kind === 'compare') {
    const ws = ensureWorkspace(next)
    const sourceMod =
      (targetModuleId ? ws.modules.find((m) => m.id === targetModuleId) : undefined) ??
      ws.modules.find((m) => m.id === ws.focused && m.open) ??
      ws.modules.find((m) => m.open && m.kind === 'activity')
    if (sourceMod?.kind === 'activity') {
      const action = reply.explanation
      const compTool =
        'sample' in action && sourceMod.tool.kind === 'plot' && sourceMod.tool.family === 'normal'
          ? { ...sourceMod.tool, sample: action.sample, title: action.label || sourceMod.tool.title }
          : 'initial' in action && sourceMod.tool.kind === 'ode'
            ? { ...sourceMod.tool, initial: action.initial, title: action.label || sourceMod.tool.title }
            : undefined
      if (compTool) {
        const id = `cmp-${landed}-${clock.now}`
        next = addModule(
          next,
          createActivityModule(id, compTool, clock.now, share.refs, 'agent', topicId, landed),
        )
        spawned.push(id)
      }
    }
  }

  // Tiles built from library files carry the same sharing condition as their entry,
  // so removing those files later keeps the tile's content private.
  if (entry?.library && spawned.length) {
    const tagged = new Set(spawned)
    // A reply with no recorded sources (a reference sheet alone) drew on the files present now.
    const sourceIds = entry.sourceIds ?? next.sources.filter((s) => s.disk).map((s) => s.id)
    next = withWorkspace(next, (w) => ({
      ...w,
      modules: w.modules.map((m) =>
        tagged.has(m.id) && m.kind !== 'document'
          ? { ...m, library: true, ...(sourceIds.length ? { sourceIds } : {}) }
          : m,
      ),
    }))
  }

  // Only cards that open on the desk count as arrivals from here on.
  const arrived = spawned.filter((id) => !waiting.includes(id))

  // 7. Anchored in-module reply (for module-scoped questions, point explanations, or explicit anchors).
  // Only truly unkeyed Beat checkpoints can be settled by teacher "move":"continue" (keyed truth stays local).
  if (reply.move === 'continue' && targetModuleId) {
    try {
      const parsedFocus = JSON.parse(share.focus) as { beatBlockKey?: string }
      const bKey = parsedFocus.beatBlockKey
      if (typeof bKey === 'string' && bKey.length <= 64) {
        const mod = ensureWorkspace(next).modules.find((m) => m.id === targetModuleId)
        if (mod?.kind === 'activity' && mod.tool.kind === 'beat' && !mod.work.beat?.completed?.[bKey]) {
          const [sStr, bStr] = bKey.split(':')
          const blk = mod.tool.stages[Number(sStr)]?.blocks[Number(bStr)]
          const bw = mod.work.beat ?? { stage: 0 }
          const vIdx = bw.variantIndex?.[bKey] ?? 0
          const activeVar = blk?.kind === 'checkpoint' && vIdx > 0 ? blk.variants?.[vIdx - 1] : undefined
          const isUnkeyed = blk?.kind === 'checkpoint' && !activeVar?.answerExpr && !blk.answerExpr && !blk.check
          if (isUnkeyed) {
            const nextWork = {
              ...mod.work,
              beat: touchBeatWork(
                { ...bw, completed: { ...(bw.completed ?? {}), [bKey]: 'assisted' as const } },
                clock.now,
              ),
            }
            next = updateModuleWork(next, mod.id, nextWork)
            if (mod.entryIndex !== undefined && mod.role !== 'detour' && mod.role !== 'saved-detour') {
              const curr = mainThread(next)
              const targetEntry = curr.entries[mod.entryIndex]
              const entryTool =
                targetEntry?.help?.action.kind === 'demonstrate' ? targetEntry.help.action.tool : targetEntry?.tool
              if (targetEntry && workMatchesTool(entryTool, nextWork)) {
                next = changeMain(next, {
                  entries: curr.entries.map((e, i) => (i === mod.entryIndex ? { ...e, work: nextWork } : e)),
                })
              }
            }
          }
        }
      }
    } catch {
      // Ignore non-JSON focus strings.
    }
  }
  const focusedActivityId =
    reply.explanation?.kind === 'point'
      ? (ensureWorkspace(next).modules.find((m) => m.id === ensureWorkspace(next).focused && m.open)?.id ??
        ensureWorkspace(next).modules.find((m) => m.open && m.kind === 'activity')?.id)
      : undefined
  const anchorModuleId = reply.anchor?.moduleId ?? targetModuleId ?? focusedActivityId
  if (anchorModuleId && !(share.check && entry?.sentWork)) {
    const ws = ensureWorkspace(next)
    const anchorModule = ws.modules.find((m) => m.id === anchorModuleId)
    if (anchorModule) {
      const noteId = `note-${landed}-${clock.now}`
      // A point explanation counts only if the board accepted it (bindHelp saved it on the entry).
      const point = reply.explanation?.kind === 'point' && entry?.help?.action.kind === 'point' ? reply.explanation : undefined
      const asked = reply.anchor?.target ?? point?.target
      // A pointer that names nothing on the module is dropped, not stored.
      const target = asked !== undefined && moduleTargets(anchorModule).includes(asked) ? asked : undefined
      const mark = target !== undefined ? (reply.anchor?.mark ?? point?.mark) : undefined
      const label = reply.anchor?.label ?? (reply.explanation?.kind === 'point' ? reply.explanation.label : undefined)
      // Explicit pointers and parked-step notices still attach an inline card note; ordinary
      // in-module replies live cleanly in the module's chat so the board never accumulates clutter.
      const keepInlineNote = !!point || !!parkId || target !== undefined
      if (keepInlineNote) {
        const note: ModuleNote = {
          id: noteId,
          ...(question ? { question } : {}),
          text: reply.text,
          ...(reply.spoiler ? { spoiler: reply.spoiler } : {}),
          ...(target !== undefined ? { target } : {}),
          ...(mark !== undefined ? { mark } : {}),
          ...(label ? { label } : {}),
          ...(reply.move ? { move: reply.move } : {}),
          ...(parkId ? { parkId } : {}),
          createdAt: clock.now,
        }
        next = addModuleNote(next, anchorModuleId, note)
      } else {
        const cleanText = reply.text.trim()
        if (question && anchorModule.chat?.at(-1)?.text !== question) {
          next = addChatMessage(next, anchorModuleId, { from: 'learner', text: question.slice(0, 8000), at: clock.now }).data
        }
        if (cleanText) {
          next = addChatMessage(next, anchorModuleId, {
            from: 'teacher',
            text: cleanText.slice(0, 8000),
            ...(reply.spoiler ? { spoiler: reply.spoiler.slice(0, 8000) } : {}),
            at: clock.now,
          }).data
        }
      }
      anchored = { moduleId: anchorModuleId, noteId, ...(target !== undefined ? { target } : {}), ...(mark !== undefined ? { mark } : {}) }
    }
  }
  // 7b. New cards stand on their own without a dismissible intro banner at the top.
  // Keep any non-empty opening reply (and any held-back spoiler) in the module's chat so nothing
  // is silently dropped, and show an intro banner only if something spilled to History.
  const waitingTitles = waiting
    .map((id) => ensureWorkspace(next).modules.find((m) => m.id === id)?.title)
    .filter((t): t is string => !!t)
  const pointer = waitingTitles.length ? `“${waitingTitles.join('”, “')}” came with this and is waiting in History.` : ''
  const trimmedReply = reply.text.trim()
  const introduced = arrived.length > 0 && !anchorModuleId
  if (introduced && pointer) {
    next = setModuleIntro(next, arrived[0]!, {
      text: pointer.slice(0, 4000),
    })
  }
  if (introduced && trimmedReply) {
    next = addChatMessage(next, arrived[0]!, {
      from: 'teacher',
      text: trimmedReply.slice(0, 8000),
      ...(reply.spoiler ? { spoiler: reply.spoiler.slice(0, 8000) } : {}),
      at: clock.now,
    }).data
  }
  if (!targetModuleId) {
    // Global composer reply updates only the compact workspace status line, never another module's state.
    // Text left on a module (its opening message or an anchored note) belongs to that module alone,
    // so it never also shows on the teacher at Home, even after the module closes.
    next = setWorkspaceStatus(next, introduced || anchored ? undefined : reply.text)
  }
  // Whatever the teacher changed, pointed at or added is shown at once: opened, restored
  // from the tray and brought to the front, with the newest addition on top.
  for (const id of new Set([updatedModuleId, anchored?.moduleId, ...arrived])) {
    if (id) next = openModule(next, id)
  }

  return { data: next, spawned: arrived, updatedModuleId, anchored, saved }
}
