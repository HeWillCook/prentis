import type { AnchorTarget, ModuleNote, Share, Subject, TeacherReply } from '../contracts'
import { mainThread } from './guidance'
import type { Clock, SavedChange } from './memory'
import {
  addModule,
  addModuleNote,
  applyModuleUpdate,
  createActivityModule,
  createReferenceModule,
  createWalkthroughModule,
  ensureWorkspace,
  moduleTargets,
  openDocumentSource,
  openModule,
  resolveDocumentSource,
  setModuleIntro,
  setWorkspaceStatus,
  withWorkspace,
} from './workspace'

export type WorkspaceTurnResult = {
  data: Subject
  spawned: string[]
  updatedModuleId?: string
  anchored?: { moduleId: string; noteId: string; target?: AnchorTarget; mark?: number }
  saved: SavedChange[]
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
  const thread = mainThread(data)
  const landed = thread.entries.length - 1
  const entry = thread.entries[landed]
  const topicId = entry?.topicId
  const spawned: string[] = []
  const saved: SavedChange[] = []
  let next = data
  let updatedModuleId: string | undefined
  let anchored: WorkspaceTurnResult['anchored']

  // 1. In-place module modification (preserves tile slot and unrelated state, with Undo).
  // The teacher may change any tile the learner asks about, from the chat or from inside a tile.
  if (reply.updateModule) {
    const res = applyModuleUpdate(next, reply.updateModule)
    if (res.updated) {
      next = res.data
      updatedModuleId = reply.updateModule.moduleId
      const mod = ensureWorkspace(next).modules.find((m) => m.id === updatedModuleId)
      saved.push({
        kind: 'module',
        label: 'Updated ' + (mod?.title ?? 'module'),
        undo: res.undo,
      })
    }
  }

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
    next = addModule(next, createReferenceModule(id, refSheet, clock.now, share.refs, 'agent', topicId))
    spawned.push(id)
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

  // 4. Interactive activity tile (added alongside existing tiles, never closing them).
  // A checkpoint may give feedback, a walkthrough, or an example, never spawn a replacement tool.
  if (!share.check && reply.tool && (!reply.plan || !entry?.plan || data.journey?.accepted === landed)) {
    const id = `act-${landed}-${clock.now}`
    next = addModule(
      next,
      createActivityModule(id, reply.tool, clock.now, share.refs, 'agent', topicId, landed),
    )
    spawned.push(id)
  }

  // 5. Walkthrough tile (independent of step navigation on other tiles).
  if (reply.walkthrough) {
    const id = `walk-${landed}-${clock.now}`
    next = addModule(
      next,
      createWalkthroughModule(id, reply.walkthrough, clock.now, share.refs, 'agent', topicId, landed),
    )
    spawned.push(id)
  }

  // 6. Visual demonstration or comparison tile (independent of step navigation on other tiles).
  if (reply.explanation?.kind === 'demonstrate') {
    const id = `demo-${landed}-${clock.now}`
    const tool = reply.explanation.tool
    const title = reply.explanation.label || tool.title
    const mod = {
      ...createActivityModule(id, tool, clock.now, share.refs, 'agent', topicId, landed),
      title,
    }
    next = addModule(next, mod)
    spawned.push(id)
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

  // 7. Anchored in-module reply (for module-scoped questions, point explanations, or explicit anchors).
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
      anchored = { moduleId: anchorModuleId, noteId, ...(target !== undefined ? { target } : {}), ...(mark !== undefined ? { mark } : {}) }
    }
  }
  // 7b. When the teacher spawns a new module, attach its message directly inside that module
  // so replies live as part of the module rather than floating on top of other cards.
  const introduced = spawned.length > 0 && !anchorModuleId && !!reply.text.trim()
  if (introduced) {
    next = setModuleIntro(next, spawned[0]!, {
      text: reply.text.slice(0, 4000),
      ...(reply.spoiler ? { spoiler: reply.spoiler.slice(0, 4000) } : {}),
    })
  }
  if (!targetModuleId) {
    // Global composer reply updates only the compact workspace status line, never another module's state.
    // Text left on a module (its opening message or an anchored note) belongs to that module alone,
    // so it never also shows on the teacher at Home, even after the module closes.
    next = setWorkspaceStatus(next, introduced || anchored ? undefined : reply.text)
  }
  // Whatever the teacher changed, pointed at or added is shown at once: opened, restored
  // from the tray and brought to the front, with the newest addition on top.
  for (const id of new Set([updatedModuleId, anchored?.moduleId, ...spawned])) {
    if (id) next = openModule(next, id)
  }

  return { data: next, spawned, updatedModuleId, anchored, saved }
}
