import {
  blankWork,
  workMatchesTool,
  type Activity,
  type AnchorTarget,
  type DocumentRef,
  type ModuleFrame,
  type ModuleIntro,
  type ModuleNote,
  type ModuleUpdate,
  type Reference,
  type ReferenceSection,
  type ReferenceSheet,
  type StoredMaterial,
  type Subject,
  type Walkthrough,
  type Work,
  type Workspace,
  type WorkspaceModule,
} from '../contracts'
import { shareFocus } from '../agent'
import { activeExplanation, targets } from './explanation'

const activeThread = (data: Subject) => data.threads.find((t) => t.id === data.active)!
function activeWalkthrough(thread: Subject['threads'][number]) {
  const board = thread.entries[thread.current]!
  return thread.entries.findLast(
    (e) =>
      (e.walkthrough || e.requestedMethod) &&
      (e === board || (!e.tool && !e.sentWork && e.boardAt === thread.current && e.position?.index === board.work.index)),
  )
}

export type WindowSnapPreset =
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'full'

const MAX_MODULES = 80
const MAX_NOTES = 16
const MAX_FOCUS_BODY = 6000
const MIN_FRAME_W = 0.22
const MIN_FRAME_H = 0.2
const PAD_X = 0.018
const PAD_TOP = 0.02
const PAD_BOTTOM = 0.105
const GAP_X = 0.018
const GAP_Y = 0.022

const round4 = (n: number) => Math.round(n * 10000) / 10000

export function clampFrame(frame: ModuleFrame): ModuleFrame {
  const w = round4(Math.min(1 - PAD_X * 2, Math.max(MIN_FRAME_W, frame.w)))
  const h = round4(Math.min(1 - PAD_TOP - 0.02, Math.max(MIN_FRAME_H, frame.h)))
  const maxX = Math.max(PAD_X, 1 - PAD_X - w)
  const maxY = Math.max(PAD_TOP, 1 - 0.02 - h)
  const x = round4(Math.min(maxX, Math.max(PAD_X, frame.x)))
  const y = round4(Math.min(maxY, Math.max(PAD_TOP, frame.y)))
  return { x, y, w, h }
}

export function snapPresetFrame(preset: WindowSnapPreset): ModuleFrame {
  const usableW = 1 - PAD_X * 2
  const usableH = 1 - PAD_TOP - PAD_BOTTOM
  const halfW = round4((usableW - GAP_X) / 2)
  const halfH = round4((usableH - GAP_Y) / 2)
  const rightX = round4(PAD_X + halfW + GAP_X)
  const bottomY = round4(PAD_TOP + halfH + GAP_Y)
  switch (preset) {
    case 'left':
      return { x: PAD_X, y: PAD_TOP, w: halfW, h: round4(usableH) }
    case 'right':
      return { x: rightX, y: PAD_TOP, w: halfW, h: round4(usableH) }
    case 'top':
      return { x: PAD_X, y: PAD_TOP, w: round4(usableW), h: halfH }
    case 'bottom':
      return { x: PAD_X, y: bottomY, w: round4(usableW), h: halfH }
    case 'top-left':
      return { x: PAD_X, y: PAD_TOP, w: halfW, h: halfH }
    case 'top-right':
      return { x: rightX, y: PAD_TOP, w: halfW, h: halfH }
    case 'bottom-left':
      return { x: PAD_X, y: bottomY, w: halfW, h: halfH }
    case 'bottom-right':
      return { x: rightX, y: bottomY, w: halfW, h: halfH }
    case 'full':
      return { x: PAD_X, y: PAD_TOP, w: round4(usableW), h: round4(usableH) }
    case 'center':
    default:
      return { x: 0.19, y: 0.03, w: 0.62, h: 0.8 }
  }
}

function isWideKind(mod: WorkspaceModule): boolean {
  if (mod.kind === 'document') return true
  if (mod.kind === 'activity') {
    return (
      mod.tool.kind === 'beat' ||
      mod.tool.kind === 'canvas' ||
      mod.tool.kind === 'plot' ||
      mod.tool.kind === 'ode' ||
      mod.tool.kind === 'diagram'
    )
  }
  return false
}

function isPrimaryBeat(mod: WorkspaceModule): boolean {
  // A reopened saved copy is practice beside the lesson, never the lesson itself.
  if (mod.savedId) return false
  return (
    mod.role === 'primary' ||
    (mod.kind === 'activity' && mod.tool.kind === 'beat' && mod.role !== 'detour' && mod.role !== 'saved-detour')
  )
}

function overlapArea(a: ModuleFrame, b: ModuleFrame): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  return ox * oy
}

// Arrange all visible modules cleanly across the fixed viewport with zero overlap.
export function autoFitFrames(modules: WorkspaceModule[]): WorkspaceModule[] {
  const visible = modules.filter((m) => m.open && !m.minimized)
  const n = visible.length
  if (n === 0) return modules

  const usableW = 1 - PAD_X * 2
  const usableH = 1 - PAD_TOP - PAD_BOTTOM
  const frames = new Map<string, ModuleFrame>()
  if (n === 1) {
    const only = visible[0]!
    frames.set(
      only.id,
      only.kind === 'activity' && only.tool.kind === 'beat'
        ? { x: 0.12, y: 0.025, w: 0.76, h: 0.83 }
        : isWideKind(only)
          ? { x: 0.14, y: 0.025, w: 0.72, h: 0.82 }
          : { x: 0.19, y: 0.03, w: 0.62, h: 0.8 },
    )
  } else if (n === 2) {
    const primary = visible.find(isPrimaryBeat)
    const other = primary ? visible.find((m) => m.id !== primary.id) : undefined
    if (primary && other) {
      // Primary Beat takes ~60% on the left; Sidecar Detour / Reference takes ~38% on the right.
      const primaryW = round4((usableW - GAP_X) * 0.61)
      const sideW = round4(usableW - GAP_X - primaryW)
      frames.set(primary.id, { x: PAD_X, y: PAD_TOP, w: primaryW, h: round4(usableH) })
      frames.set(other.id, { x: round4(PAD_X + primaryW + GAP_X), y: PAD_TOP, w: sideW, h: round4(usableH) })
    } else {
      frames.set(visible[0]!.id, snapPresetFrame('left'))
      frames.set(visible[1]!.id, snapPresetFrame('right'))
    }
  } else if (n === 3) {
    const primary = visible.find(isPrimaryBeat)
    const others = primary ? visible.filter((m) => m.id !== primary.id) : undefined
    if (primary && others && others.length === 2) {
      const primaryW = round4((usableW - GAP_X) * 0.58)
      const sideW = round4(usableW - GAP_X - primaryW)
      const halfH = round4((usableH - GAP_Y) / 2)
      const sideX = round4(PAD_X + primaryW + GAP_X)
      frames.set(primary.id, { x: PAD_X, y: PAD_TOP, w: primaryW, h: round4(usableH) })
      frames.set(others[0]!.id, { x: sideX, y: PAD_TOP, w: sideW, h: halfH })
      frames.set(others[1]!.id, { x: sideX, y: round4(PAD_TOP + halfH + GAP_Y), w: sideW, h: halfH })
    } else {
      frames.set(visible[0]!.id, snapPresetFrame('left'))
      frames.set(visible[1]!.id, snapPresetFrame('top-right'))
      frames.set(visible[2]!.id, snapPresetFrame('bottom-right'))
    }
  } else if (n === 4) {
    frames.set(visible[0]!.id, snapPresetFrame('top-left'))
    frames.set(visible[1]!.id, snapPresetFrame('top-right'))
    frames.set(visible[2]!.id, snapPresetFrame('bottom-left'))
    frames.set(visible[3]!.id, snapPresetFrame('bottom-right'))
  } else {
    const cols = Math.ceil(Math.sqrt(n))
    const rows = Math.ceil(n / cols)
    const usableW = 1 - PAD_X * 2
    const usableH = 1 - PAD_TOP - PAD_BOTTOM
    const cellW = round4((usableW - GAP_X * (cols - 1)) / cols)
    const cellH = round4((usableH - GAP_Y * (rows - 1)) / rows)
    visible.forEach((m, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      frames.set(
        m.id,
        clampFrame({
          x: PAD_X + col * (cellW + GAP_X),
          y: PAD_TOP + row * (cellH + GAP_Y),
          w: cellW,
          h: cellH,
        }),
      )
    })
  }

  return modules.map((m) => {
    const f = frames.get(m.id)
    return f ? { ...m, frame: f } : m
  })
}

function ensureFrames(modules: WorkspaceModule[]): WorkspaceModule[] {
  const missing = modules.some((m) => m.open && !m.minimized && !m.frame)
  if (!missing) return modules
  return autoFitFrames(modules)
}

export function legacyModuleId(entryIndex: number, suffix: 'tool' | 'help' | 'walk' | 'note' = 'tool') {
  return `legacy-${entryIndex}-${suffix}`
}

// Lazily derive a tiled workspace from an existing subject that has no workspace yet.
export function ensureWorkspace(data: Subject): Workspace {
  if (data.workspace) {
    const modules = ensureFrames(data.workspace.modules)
    return modules === data.workspace.modules ? data.workspace : { ...data.workspace, modules }
  }
  const thread = activeThread(data)
  const modules: WorkspaceModule[] = []
  const activeEntry = thread.entries[thread.current]

  // Include all historical tools/walkthroughs/insights as closed modules except the active desk items.
  thread.entries.forEach((entry, index) => {
    if (entry.tool) {
      const open = index === thread.current
      const mod: WorkspaceModule = {
        id: legacyModuleId(index, 'tool'),
        kind: 'activity',
        open,
        title: entry.tool.title,
        topicId: entry.topicId,
        createdAt: index + 1,
        origin: entry.origin,
        refs: entry.refs,
        ...(entry.library ? { library: true } : {}),
        ...(entry.sourceIds ? { sourceIds: entry.sourceIds } : {}),
        tool: entry.tool,
        work: entry.work,
        notes: [],
        entryIndex: index,
      }
      modules.push(mod)
    }
    if (entry.walkthrough && !entry.methodClosed) {
      const activeMethod = activeWalkthrough(thread)
      const open = activeMethod === entry
      const mod: WorkspaceModule = {
        id: legacyModuleId(index, 'walk'),
        kind: 'walkthrough',
        open,
        title: entry.walkthrough.title,
        topicId: entry.topicId,
        createdAt: index + 1,
        origin: entry.origin,
        refs: entry.refs,
        ...(entry.library ? { library: true } : {}),
        ...(entry.sourceIds ? { sourceIds: entry.sourceIds } : {}),
        walkthrough: entry.walkthrough,
        part: entry.methodPart ?? 0,
        notes: [],
        entryIndex: index,
      }
      modules.push(mod)
    }
    if (entry.help && entry.help.action.kind === 'demonstrate') {
      const current = activeExplanation(thread)
      const open = current?.entry === entry
      const mod: WorkspaceModule = {
        id: legacyModuleId(index, 'help'),
        kind: 'activity',
        open,
        title: entry.help.action.label || entry.help.action.tool.title,
        topicId: entry.topicId,
        createdAt: index + 1,
        origin: entry.origin,
        refs: entry.refs,
        ...(entry.library ? { library: true } : {}),
        ...(entry.sourceIds ? { sourceIds: entry.sourceIds } : {}),
        tool: entry.help.action.tool,
        work: entry.work,
        notes: [],
        entryIndex: index,
      }
      modules.push(mod)
    }
    if (entry.insight && !entry.tool && !entry.walkthrough) {
      const mod: WorkspaceModule = {
        id: legacyModuleId(index, 'note'),
        kind: 'reference',
        open: false,
        title: entry.insight.title,
        topicId: entry.topicId,
        createdAt: index + 1,
        origin: entry.origin,
        refs: entry.refs,
        ...(entry.library ? { library: true } : {}),
        ...(entry.sourceIds ? { sourceIds: entry.sourceIds } : {}),
        sections: [{ id: 's1', body: entry.insight.body }],
        notes: [],
        entryIndex: index,
      }
      modules.push(mod)
    }
  })

  const bounded = ensureFrames(modules.slice(-MAX_MODULES))
  const focused = bounded.find((m) => m.open && !m.minimized)?.id
  return {
    modules: bounded,
    ...(focused ? { focused } : {}),
    ...(activeEntry?.text ? { status: activeEntry.text.slice(0, 1000) } : {}),
  }
}

export function withWorkspace(data: Subject, update: (ws: Workspace) => Workspace): Subject {
  const current = ensureWorkspace(data)
  const next = update(current)
  const modules = ensureFrames(next.modules)
  const focused =
    next.focused && modules.some((m) => m.id === next.focused && m.open && !m.minimized)
      ? next.focused
      : modules.find((m) => m.open && !m.minimized)?.id
  return {
    ...data,
    workspace: {
      modules,
      ...(focused ? { focused } : {}),
      ...(next.status ? { status: next.status.slice(0, 1000) } : {}),
    },
  }
}

export function hasLearnerState(m: WorkspaceModule) {
  if (m.notes.length) return true
  if (m.kind === 'activity') return JSON.stringify(m.work) !== JSON.stringify(blankWork)
  return m.kind === 'walkthrough' && m.part > 0
}

export function addModule(data: Subject, mod: WorkspaceModule): Subject {
  return withWorkspace(data, (ws) => {
    const existing = ws.modules.find((m) => m.id === mod.id)
    if (existing) {
      const updated = ws.modules.map((m) => (m.id === mod.id ? mod : m))
      const modules = mod.open && !mod.minimized && !mod.frame ? autoFitFrames(updated) : updated
      return { ...ws, modules, focused: mod.open && !mod.minimized ? mod.id : ws.focused }
    }
    let modules = [...ws.modules]
    // Clean Beat turnover: when a new primary Beat arrives, tuck any prior open primary Beat into the Shelf tray
    // and close its temporary detours while preserving pinned references and documents untouched.
    const incomingPrimaryBeat = mod.open && !mod.minimized && isPrimaryBeat(mod)
    if (incomingPrimaryBeat) {
      const priorPrimaryIds = new Set(
        modules
          .filter((m) => m.open && !m.minimized && isPrimaryBeat(m))
          .map((m) => m.id),
      )
      if (priorPrimaryIds.size > 0) {
        modules = modules.map((m) => {
          if (priorPrimaryIds.has(m.id)) {
            return { ...m, minimized: true }
          }
          if (m.open && m.role === 'detour' && m.originModuleId && priorPrimaryIds.has(m.originModuleId)) {
            const { minimized: _min, ...rest } = m
            return { ...rest, open: false }
          }
          return m
        })
      }
    }
    modules.push(mod)
    if (modules.length > MAX_MODULES) {
      // Drop oldest closed/minimized modules before ever dropping an active visible tile.
      const cleanClosed = modules.findIndex((m) => !m.open && !hasLearnerState(m))
      const anyClosed = modules.findIndex((m) => !m.open)
      const cleanMin = modules.findIndex((m) => m.minimized && !hasLearnerState(m))
      const anyMin = modules.findIndex((m) => m.minimized)
      const dropIndex =
        cleanClosed >= 0 ? cleanClosed : anyClosed >= 0 ? anyClosed : cleanMin >= 0 ? cleanMin : anyMin
      if (dropIndex >= 0) modules = [...modules.slice(0, dropIndex), ...modules.slice(dropIndex + 1)]
      else modules = modules.slice(-MAX_MODULES)
    }
    if (mod.open && !mod.minimized && !mod.frame) {
      // Auto-fit all visible modules cleanly so new windows never pile on top of existing ones.
      modules = autoFitFrames(modules)
    }
    return { ...ws, modules, focused: mod.open && !mod.minimized ? mod.id : ws.focused }
  })
}

export function openModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const target = ws.modules.find((m) => m.id === moduleId)
    if (!target) return ws
    const wasVisible = target.open && !target.minimized
    const visibleOthers = ws.modules.filter((m) => m.open && !m.minimized && m.id !== moduleId)
    const saved = target.frame
    const savedOverlaps =
      !!saved &&
      visibleOthers.some((other) => {
        const of = other.frame ?? snapPresetFrame('center')
        return overlapArea(saved, of) > saved.w * saved.h * 0.18
      })
    let modules = ws.modules.map((m) => {
      if (m.id !== moduleId) return m
      const { minimized: _min, ...rest } = m
      return { ...rest, open: true }
    })
    if (!wasVisible && (!saved || savedOverlaps)) {
      modules = autoFitFrames(modules)
    }
    return { ...ws, modules, focused: moduleId }
  })
}

export function setModuleIntro(data: Subject, moduleId: string, intro: ModuleIntro): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => (m.id === moduleId ? { ...m, intro } : m)),
  }))
}

export function dismissModuleIntro(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId && m.intro ? { ...m, intro: { ...m.intro, dismissed: true } } : m,
    ),
  }))
}

export function revealModuleIntroSpoiler(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId && m.intro?.spoiler
        ? { ...m, intro: { text: m.intro.spoiler, dismissed: m.intro.dismissed } }
        : m,
    ),
  }))
}

// Briefly tucks a module into the corner minimized tray, preserving its frame and all state.
export function minimizeModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    if (!ws.modules.some((m) => m.id === moduleId && m.open)) return ws
    const modules = ws.modules.map((m) => (m.id === moduleId ? { ...m, minimized: true } : m))
    const nextFocus = ws.focused === moduleId ? modules.find((m) => m.open && !m.minimized)?.id : ws.focused
    return { ...ws, modules, focused: nextFocus }
  })
}

// Restores a minimized (or closed) module back onto the workspace at its saved frame.
export function restoreModule(data: Subject, moduleId: string): Subject {
  return openModule(data, moduleId)
}

export function moveResizeModule(data: Subject, moduleId: string, frame: ModuleFrame): Subject {
  return withWorkspace(data, (ws) => {
    if (!ws.modules.some((m) => m.id === moduleId)) return ws
    const clamped = clampFrame(frame)
    const modules = ws.modules.map((m) => (m.id === moduleId ? { ...m, frame: clamped } : m))
    return { ...ws, modules, focused: moduleId }
  })
}

export function snapModuleFrame(data: Subject, moduleId: string, preset: WindowSnapPreset): Subject {
  return withWorkspace(data, (ws) => {
    if (!ws.modules.some((m) => m.id === moduleId)) return ws
    const frame = snapPresetFrame(preset)
    const modules = ws.modules.map((m) => {
      if (m.id !== moduleId) return m
      const { minimized: _min, ...rest } = m
      return { ...rest, open: true, frame }
    })
    return { ...ws, modules, focused: moduleId }
  })
}

// Non-destructive: closes the module from the desk while keeping it in History/Notebook.
export function closeModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const closing = ws.modules.find((m) => m.id === moduleId)
    let modules = ws.modules.map((m) => {
      if (m.id !== moduleId) return m
      const { minimized: _min, ...rest } = m
      return { ...rest, open: false }
    })
    // When closing a temporary Sidecar Detour leaves a primary Beat behind, smoothly restore the centerpiece layout.
    if (closing?.role === 'detour') {
      const remaining = modules.filter((m) => m.open && !m.minimized)
      if (remaining.some(isPrimaryBeat)) {
        modules = autoFitFrames(modules)
      }
    }
    const nextFocus =
      closing?.role === 'detour' && closing.originModuleId && modules.some((m) => m.id === closing.originModuleId && m.open && !m.minimized)
        ? closing.originModuleId
        : ws.focused
    return { ...ws, modules, focused: nextFocus }
  })
}

// Explicit deletion from history: removes the module permanently.
export function deleteModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const modules = ws.modules.filter((m) => m.id !== moduleId)
    return { ...ws, modules }
  })
}

export function focusModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) =>
    ws.modules.some((m) => m.id === moduleId && m.open && !m.minimized) ? { ...ws, focused: moduleId } : ws,
  )
}

export function setWorkspaceStatus(data: Subject, status: string | undefined): Subject {
  return withWorkspace(data, (ws) => ({ ...ws, status }))
}

// Per-module state updates: strictly isolated to the addressed moduleId.
export function updateModuleWork(data: Subject, moduleId: string, work: Work): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => (m.id === moduleId && m.kind === 'activity' ? { ...m, work } : m)),
  }))
}

export function updateModulePart(data: Subject, moduleId: string, part: number): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId && m.kind === 'walkthrough'
        ? { ...m, part: Math.max(0, Math.min(part, m.walkthrough.steps.length - 1)) }
        : m,
    ),
  }))
}

export function updateModuleDocument(
  data: Subject,
  moduleId: string,
  patch: { page?: number; zoom?: number },
): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId && m.kind === 'document'
        ? {
            ...m,
            page: patch.page !== undefined ? Math.max(1, Math.min(2000, Math.round(patch.page))) : m.page,
            zoom: patch.zoom !== undefined ? Math.max(0.5, Math.min(3, Math.round(patch.zoom * 100) / 100)) : m.zoom,
          }
        : m,
    ),
  }))
}

export function addModuleNote(data: Subject, moduleId: string, note: ModuleNote): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId ? { ...m, notes: [...m.notes, note].slice(-MAX_NOTES) } : m,
    ),
  }))
}

export function dismissModuleNote(data: Subject, moduleId: string, noteId: string): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId
        ? { ...m, notes: m.notes.map((n) => (n.id === noteId ? { ...n, dismissed: true } : n)) }
        : m,
    ),
  }))
}

export function revealModuleNoteSpoiler(data: Subject, moduleId: string, noteId: string): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId
        ? {
            ...m,
            notes: m.notes.map((n) =>
              n.id === noteId && n.spoiler ? { ...n, text: n.spoiler, spoiler: undefined } : n,
            ),
          }
        : m,
    ),
  }))
}

export function applyModuleUpdate(
  data: Subject,
  patch: ModuleUpdate,
): { data: Subject; updated: boolean; undo?: (live: Subject) => Subject } {
  const ws = ensureWorkspace(data)
  const before = ws.modules.find((m) => m.id === patch.moduleId)
  if (!before) return { data, updated: false }

  let next: WorkspaceModule = before
  const title = patch.title ?? before.title

  if (before.kind === 'reference') {
    const sections = patch.sections
      ? uniqueSectionIds(patch.sections)
      : patch.appendSections
        ? uniqueSectionIds([...before.sections, ...patch.appendSections].slice(0, 24))
        : before.sections
    if (sections !== before.sections || title !== before.title) next = { ...before, title, sections }
  } else if (before.kind === 'activity') {
    if (patch.tool) {
      const sameKind = patch.tool.kind === before.tool.kind
      // Replacing a Beat resets Beat progress so prior completion/input marks never carry onto new problems.
      const work =
        patch.tool.kind === 'beat'
          ? {
              ...blankWork,
              ...(patch.tool.control ? { value: patch.tool.control.start } : {}),
              beat: { stage: 0 },
            }
          : sameKind
            ? clampWorkForTool(patch.tool, before.work)
            : blankWork
      next = { ...before, title: patch.title ?? patch.tool.title, tool: patch.tool, work }
    } else if (title !== before.title) {
      next = { ...before, title }
    }
  } else if (before.kind === 'walkthrough') {
    if (patch.walkthrough) {
      const part = Math.min(before.part, patch.walkthrough.steps.length - 1)
      next = { ...before, title: patch.title ?? patch.walkthrough.title, walkthrough: patch.walkthrough, part }
    } else if (title !== before.title) {
      next = { ...before, title }
    }
  } else if (before.kind === 'document') {
    const page = patch.page !== undefined ? Math.max(1, Math.min(2000, patch.page)) : before.page
    if (page !== before.page || title !== before.title) next = { ...before, title, page }
  }

  if (next === before) return { data, updated: false }
  const after = next
  // An activity that is also a thread entry keeps the entry's tool and work in step with the tile.
  const syncEntry = (d: Subject, from: WorkspaceModule, to: WorkspaceModule): Subject => {
    if (from.kind !== 'activity' || to.kind !== 'activity' || from.tool === to.tool) return d
    const index = to.entryIndex
    const thread = activeThread(d)
    const entry = index === undefined ? undefined : thread.entries[index]
    // Compare by value: after a reload the entry and the tile no longer share one object.
    if (!entry?.tool || JSON.stringify(entry.tool) !== JSON.stringify(from.tool)) return d
    const entries = thread.entries.map((e, i) => (i === index ? { ...e, tool: to.tool, work: to.work } : e))
    return { ...d, threads: d.threads.map((t) => (t.id === thread.id ? { ...t, entries } : t)) }
  }
  const updatedData = syncEntry(
    withWorkspace(data, (w) => ({ ...w, modules: w.modules.map((m) => (m.id === patch.moduleId ? after : m)) })),
    before,
    after,
  )
  return {
    data: updatedData,
    updated: true,
    // Undo gives back only what this update changed; the learner's later work, notes and frame stay.
    undo: (live) => {
      const current = ensureWorkspace(live).modules.find((m) => m.id === before.id)
      if (!current || current.kind !== before.kind) return live
      let restored: WorkspaceModule = current
      if (current.title === after.title) restored = { ...restored, title: before.title }
      if (restored.kind === 'reference' && before.kind === 'reference' && after.kind === 'reference') {
        if (restored.sections === after.sections) restored = { ...restored, sections: before.sections }
      } else if (restored.kind === 'activity' && before.kind === 'activity' && after.kind === 'activity') {
        if (restored.tool === after.tool)
          restored = {
            ...restored,
            tool: before.tool,
            work: restored.work === after.work ? before.work : fitWork(before.tool, restored.work),
          }
      } else if (restored.kind === 'walkthrough' && before.kind === 'walkthrough' && after.kind === 'walkthrough') {
        if (restored.walkthrough === after.walkthrough)
          restored = {
            ...restored,
            walkthrough: before.walkthrough,
            part: restored.part === after.part ? before.part : Math.min(restored.part, before.walkthrough.steps.length - 1),
          }
      } else if (restored.kind === 'document' && before.kind === 'document' && after.kind === 'document') {
        if (restored.page === after.page) restored = { ...restored, page: before.page }
      }
      const out = withWorkspace(live, (w) => ({
        ...w,
        modules: w.modules.map((m) => (m.id === before.id ? restored : m)),
      }))
      return syncEntry(out, current, restored)
    },
  }
}

// Work the learner changed after an update must still fit the tool Undo restores.
function fitWork(tool: Activity, work: Work): Work {
  if (workMatchesTool(tool, work)) return work
  const clamped = clampWorkForTool(tool, work)
  return workMatchesTool(tool, clamped) ? clamped : blankWork
}

function clampWorkForTool(tool: Activity, work: Work): Work {
  if (tool.kind === 'steps') {
    return { ...work, index: Math.min(work.index, tool.steps.length - 1) }
  }
  if (tool.kind === 'cards') {
    return { ...work, index: Math.min(work.index, tool.cards.length - 1) }
  }
  if (tool.kind === 'canvas') {
    const value =
      work.value !== undefined && work.value >= tool.control.min && work.value <= tool.control.max
        ? work.value
        : tool.control.start
    return { ...work, value }
  }
  if (tool.kind === 'beat') {
    const value =
      tool.control && work.value !== undefined && work.value >= tool.control.min && work.value <= tool.control.max
        ? work.value
        : tool.control?.start
    const stage = work.beat ? Math.min(work.beat.stage, tool.stages.length - 1) : 0
    return {
      ...work,
      ...(value !== undefined ? { value } : { value: undefined }),
      beat: work.beat ? { ...work.beat, stage } : { stage },
    }
  }
  return blankWork
}

// Strictly resolves a teacher's document reference against registered subject sources only.
export function resolveDocumentSource(data: Subject, ref: DocumentRef): StoredMaterial | undefined {
  if (ref.sourceId) {
    return data.sources.find((s) => s.id === ref.sourceId)
  }
  if (typeof ref.file === 'number') {
    const diskSources = data.sources.filter((s) => s.disk)
    return diskSources[ref.file] ?? data.sources[ref.file]
  }
  if (typeof ref.file === 'string') {
    const needle = ref.file.trim().toLowerCase()
    const exact = data.sources.find(
      (s) => s.name.toLowerCase() === needle || s.disk?.path.toLowerCase() === needle,
    )
    if (exact) return exact
    return data.sources.find(
      (s) => s.name.toLowerCase().includes(needle) || s.disk?.path.toLowerCase().endsWith('/' + needle),
    )
  }
  return undefined
}

export function openDocumentSource(
  data: Subject,
  source: StoredMaterial,
  page = 1,
  now = 1,
): { data: Subject; moduleId: string } {
  const ws = ensureWorkspace(data)
  const existing = ws.modules.find((m) => m.kind === 'document' && m.sourceId === source.id)
  if (existing && existing.kind === 'document') {
    let next = openModule(data, existing.id)
    if (page !== existing.page) next = updateModuleDocument(next, existing.id, { page })
    return { data: next, moduleId: existing.id }
  }
  const moduleId = `doc-${source.id}`
  const mod: WorkspaceModule = {
    id: moduleId,
    kind: 'document',
    open: true,
    title: source.name,
    createdAt: now,
    origin: 'folder',
    refs: [],
    sourceIds: [source.id],
    sourceId: source.id,
    page: Math.max(1, Math.min(2000, Math.round(page))),
    zoom: 1,
    notes: [],
  }
  return { data: addModule(data, mod), moduleId }
}

// Explicit ids keep their first occurrence; a repeat or missing id takes the first free sN.
export function uniqueSectionIds(sections: ReferenceSection[]): ReferenceSection[] {
  const used = new Set<string>()
  const keep = sections.map((s) => {
    if (s.id === undefined || used.has(s.id)) return false
    used.add(s.id)
    return true
  })
  return sections.map((s, i) => {
    if (keep[i]) return s
    let n = i + 1
    while (used.has('s' + n)) n++
    used.add('s' + n)
    return { ...s, id: 's' + n }
  })
}

export function createReferenceModule(
  id: string,
  sheet: ReferenceSheet,
  now: number,
  refs: Reference[] = [],
  origin: 'local' | 'agent' | 'folder' = 'agent',
  topicId?: string,
): WorkspaceModule {
  return {
    id,
    kind: 'reference',
    open: true,
    title: sheet.title,
    ...(topicId ? { topicId } : {}),
    createdAt: now,
    origin,
    refs,
    sections: uniqueSectionIds(sheet.sections),
    notes: [],
  }
}

export function createActivityModule(
  id: string,
  tool: Activity,
  now: number,
  refs: Reference[] = [],
  origin: 'local' | 'agent' | 'folder' = 'agent',
  topicId?: string,
  entryIndex?: number,
  meta?: { role?: 'primary' | 'detour'; originModuleId?: string; originLabel?: string },
): WorkspaceModule {
  return {
    id,
    kind: 'activity',
    open: true,
    ...(meta?.role ? { role: meta.role } : {}),
    ...(meta?.originModuleId ? { originModuleId: meta.originModuleId } : {}),
    ...(meta?.originLabel ? { originLabel: meta.originLabel } : {}),
    title: tool.title,
    ...(topicId ? { topicId } : {}),
    createdAt: now,
    origin,
    refs,
    tool,
    work: tool.kind === 'beat' ? { ...blankWork, beat: { stage: 0 } } : blankWork,
    notes: [],
    ...(entryIndex !== undefined ? { entryIndex } : {}),
  }
}

export function pinBlockAsReference(
  data: Subject,
  sourceModuleId: string,
  title: string,
  sections: ReferenceSection[],
  now: number,
  topicId?: string,
): { data: Subject; moduleId: string } {
  const id = `pin-${now}`
  const safeTitle = title.trim().slice(0, 280) || 'Pinned reference'
  const safeSections: ReferenceSection[] = []
  let budget = 15000
  for (let i = 0; i < Math.min(sections.length, 24); i++) {
    const s = sections[i]!
    const body = s.body.trim().slice(0, Math.min(3900, Math.max(1, budget)))
    if (!body) continue
    const sec: ReferenceSection = {
      id: s.id ?? `s${i + 1}`,
      ...(s.heading?.trim() ? { heading: s.heading.trim().slice(0, 280) } : {}),
      body,
    }
    const cost = JSON.stringify(sec).length
    if (cost > budget && safeSections.length > 0) break
    safeSections.push(sec)
    budget -= cost
    if (budget <= 100) break
  }
  const sourceMod = ensureWorkspace(data).modules.find((m) => m.id === sourceModuleId)
  const baseMod = createReferenceModule(
    id,
    { title: safeTitle, sections: safeSections.length ? safeSections : [{ id: 's1', body: safeTitle }] },
    now,
    sourceMod?.refs ?? [],
    'local',
    topicId,
  )
  const mod: WorkspaceModule = sourceMod?.library
    ? { ...baseMod, library: true, ...(sourceMod.sourceIds?.length ? { sourceIds: sourceMod.sourceIds } : {}) }
    : baseMod
  return { data: addModule(data, mod), moduleId: id }
}

export function keepDetourOnDesk(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => {
      if (m.id !== moduleId || m.role !== 'detour') return m
      const { originModuleId: _o, originLabel: _l, ...rest } = m
      return { ...rest, role: 'saved-detour' as const }
    }),
  }))
}

export function createWalkthroughModule(
  id: string,
  wt: Walkthrough,
  now: number,
  refs: Reference[] = [],
  origin: 'local' | 'agent' | 'folder' = 'agent',
  topicId?: string,
  entryIndex?: number,
): WorkspaceModule {
  return {
    id,
    kind: 'walkthrough',
    open: true,
    title: wt.title,
    ...(topicId ? { topicId } : {}),
    createdAt: now,
    origin,
    refs,
    walkthrough: wt,
    part: 0,
    notes: [],
    ...(entryIndex !== undefined ? { entryIndex } : {}),
  }
}

export function moduleTargets(mod: WorkspaceModule): AnchorTarget[] {
  if (mod.kind === 'activity') return [...targets({ tool: mod.tool, work: mod.work }).keys()]
  if (mod.kind === 'reference') {
    const out: AnchorTarget[] = []
    mod.sections.forEach((s, i) => {
      out.push(i + 1)
      if (s.id) out.push(s.id)
    })
    return out
  }
  if (mod.kind === 'walkthrough') {
    return mod.walkthrough.steps.map((_, i) => i + 1)
  }
  return [mod.page]
}

export function describeOpenModules(data: Subject) {
  const ws = ensureWorkspace(data)
  return ws.modules
    .filter((m) => m.open)
    .map((m) => ({
      id: m.id,
      kind: m.kind === 'activity' ? m.tool.kind : m.kind,
      title: m.title,
      ...(m.minimized ? { minimized: true } : {}),
      ...(m.kind === 'document' ? { sourceId: m.sourceId, page: m.page } : {}),
      ...(m.kind === 'reference' ? { sections: m.sections.length } : {}),
      ...(m.kind === 'activity' && m.tool.kind === 'steps' ? { step: m.work.index + 1, totalSteps: m.tool.steps.length } : {}),
      ...(m.kind === 'activity' && m.tool.kind === 'beat'
        ? {
            archetype: m.tool.archetype,
            stage: (m.work.beat?.stage ?? 0) + 1,
            totalStages: m.tool.stages.length,
          }
        : {}),
      ...(m.role ? { role: m.role } : {}),
      ...(m.kind === 'walkthrough' ? { part: m.part + 1, totalParts: m.walkthrough.steps.length } : {}),
    }))
}

export function describeModuleFocus(mod: WorkspaceModule, data: Subject): Record<string, unknown> {
  if (mod.kind === 'activity') {
    const base = shareFocus(mod.tool, mod.work) ?? {}
    return {
      ...base,
      moduleId: mod.id,
      moduleKind: 'activity',
      targets: moduleTargets(mod),
    }
  }
  if (mod.kind === 'reference') {
    // Share.focus is bounded, so a long sheet gets less of each section rather than a failed send.
    let room = MAX_FOCUS_BODY
    return {
      moduleId: mod.id,
      moduleKind: 'reference',
      title: mod.title,
      sections: mod.sections.map((s, i) => {
        const body = s.body.slice(0, Math.min(600, room))
        room -= body.length
        return {
          index: i + 1,
          ...(s.id ? { id: s.id } : {}),
          ...(s.heading ? { heading: s.heading } : {}),
          body,
        }
      }),
      targets: moduleTargets(mod),
    }
  }
  if (mod.kind === 'walkthrough') {
    const part = Math.min(mod.part, mod.walkthrough.steps.length - 1)
    const step = mod.walkthrough.steps[part]!
    return {
      moduleId: mod.id,
      moduleKind: 'walkthrough',
      view: 'walkthrough',
      part: part + 1,
      walkthrough: {
        title: mod.walkthrough.title,
        part: part + 1,
        total: mod.walkthrough.steps.length,
        how: step.how,
        why: step.why,
      },
      targets: moduleTargets(mod),
    }
  }
  const source = data.sources.find((s) => s.id === mod.sourceId)
  return {
    moduleId: mod.id,
    moduleKind: 'document',
    sourceId: mod.sourceId,
    file: source?.name ?? mod.title,
    page: mod.page,
  }
}
