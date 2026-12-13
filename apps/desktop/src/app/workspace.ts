import {
  blankWork,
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
  type TileNode,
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

export type SnapZone = 'left' | 'right' | 'top' | 'bottom' | 'swap'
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
export type SplitPath = ('first' | 'second')[]

const MIN_RATIO = 0.22
const MAX_RATIO = 0.78
const MAX_MODULES = 80
const MAX_NOTES = 16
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
      mod.tool.kind === 'canvas' ||
      mod.tool.kind === 'plot' ||
      mod.tool.kind === 'ode' ||
      mod.tool.kind === 'diagram'
    )
  }
  return false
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

  const frames = new Map<string, ModuleFrame>()
  if (n === 1) {
    const only = visible[0]!
    frames.set(
      only.id,
      isWideKind(only) ? { x: 0.14, y: 0.025, w: 0.72, h: 0.82 } : { x: 0.19, y: 0.03, w: 0.62, h: 0.8 },
    )
  } else if (n === 2) {
    frames.set(visible[0]!.id, snapPresetFrame('left'))
    frames.set(visible[1]!.id, snapPresetFrame('right'))
  } else if (n === 3) {
    frames.set(visible[0]!.id, snapPresetFrame('left'))
    frames.set(visible[1]!.id, snapPresetFrame('top-right'))
    frames.set(visible[2]!.id, snapPresetFrame('bottom-right'))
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

// Compute a clean initial frame for a single module without moving existing ones.
export function defaultFrameFor(existingVisible: WorkspaceModule[], mod: WorkspaceModule): ModuleFrame {
  if (existingVisible.length === 0) {
    return isWideKind(mod)
      ? { x: 0.14, y: 0.025, w: 0.72, h: 0.82 }
      : { x: 0.19, y: 0.03, w: 0.62, h: 0.8 }
  }
  const taken = existingVisible.map((m) => m.frame ?? snapPresetFrame('center'))
  const candidates: ModuleFrame[] = [
    snapPresetFrame('right'),
    snapPresetFrame('left'),
    snapPresetFrame('top-right'),
    snapPresetFrame('bottom-right'),
    snapPresetFrame('bottom-left'),
    snapPresetFrame('top-left'),
  ]
  let best = candidates[0]!
  let bestOverlap = Infinity
  for (const cand of candidates) {
    const score = taken.reduce((sum, f) => sum + overlapArea(cand, f), 0)
    if (score < bestOverlap) {
      bestOverlap = score
      best = cand
    }
  }
  return best
}

export function clampRatio(ratio: number) {
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, Math.round(ratio * 1000) / 1000))
}

export function leafIds(node: TileNode | undefined): string[] {
  if (!node) return []
  return node.kind === 'leaf' ? [node.moduleId] : [...leafIds(node.first), ...leafIds(node.second)]
}

function containsLeaf(node: TileNode | undefined, moduleId: string): boolean {
  if (!node) return false
  return node.kind === 'leaf'
    ? node.moduleId === moduleId
    : containsLeaf(node.first, moduleId) || containsLeaf(node.second, moduleId)
}

function minDepth(node: TileNode): number {
  return node.kind === 'leaf' ? 0 : 1 + Math.min(minDepth(node.first), minDepth(node.second))
}

function splitAtLeaf(
  node: TileNode,
  targetId: string,
  newId: string,
  direction: 'row' | 'column',
  before: boolean,
): TileNode {
  if (node.kind === 'leaf') {
    if (node.moduleId !== targetId) return node
    const fresh: TileNode = { kind: 'leaf', moduleId: newId }
    return {
      kind: 'split',
      direction,
      ratio: 0.5,
      first: before ? fresh : node,
      second: before ? node : fresh,
    }
  }
  return {
    ...node,
    first: splitAtLeaf(node.first, targetId, newId, direction, before),
    second: splitAtLeaf(node.second, targetId, newId, direction, before),
  }
}

function insertBalanced(node: TileNode, moduleId: string, depth: number): TileNode {
  if (node.kind === 'leaf') {
    return {
      kind: 'split',
      direction: depth % 2 === 0 ? 'row' : 'column',
      ratio: 0.5,
      first: node,
      second: { kind: 'leaf', moduleId },
    }
  }
  // Prefer filling the right/bottom side when depths tie, keeping the primary tile stable on the left.
  if (minDepth(node.second) <= minDepth(node.first)) {
    return { ...node, second: insertBalanced(node.second, moduleId, depth + 1) }
  }
  return { ...node, first: insertBalanced(node.first, moduleId, depth + 1) }
}

export function insertTile(layout: TileNode | undefined, moduleId: string, beside?: string): TileNode {
  if (!layout) return { kind: 'leaf', moduleId }
  if (containsLeaf(layout, moduleId)) return layout
  if (beside && containsLeaf(layout, beside)) {
    const count = leafIds(layout).length
    const direction: 'row' | 'column' = count === 1 ? 'row' : 'column'
    return splitAtLeaf(layout, beside, moduleId, direction, false)
  }
  return insertBalanced(layout, moduleId, 0)
}

export function removeTile(layout: TileNode | undefined, moduleId: string): TileNode | undefined {
  if (!layout) return undefined
  if (layout.kind === 'leaf') return layout.moduleId === moduleId ? undefined : layout
  const first = removeTile(layout.first, moduleId)
  const second = removeTile(layout.second, moduleId)
  if (!first) return second
  if (!second) return first
  if (first === layout.first && second === layout.second) return layout
  return { ...layout, first, second }
}

function swapLeaves(node: TileNode, a: string, b: string): TileNode {
  if (node.kind === 'leaf') {
    if (node.moduleId === a) return { kind: 'leaf', moduleId: b }
    if (node.moduleId === b) return { kind: 'leaf', moduleId: a }
    return node
  }
  return { ...node, first: swapLeaves(node.first, a, b), second: swapLeaves(node.second, a, b) }
}

export function snapTile(
  layout: TileNode | undefined,
  movingId: string,
  targetId: string,
  zone: SnapZone,
): TileNode | undefined {
  if (!layout || movingId === targetId) return layout
  if (!containsLeaf(layout, movingId) || !containsLeaf(layout, targetId)) return layout
  if (zone === 'swap') return swapLeaves(layout, movingId, targetId)
  const without = removeTile(layout, movingId)
  if (!without) return { kind: 'leaf', moduleId: movingId }
  const direction: 'row' | 'column' = zone === 'left' || zone === 'right' ? 'row' : 'column'
  const before = zone === 'left' || zone === 'top'
  return splitAtLeaf(without, targetId, movingId, direction, before)
}

export function resizeSplit(
  layout: TileNode | undefined,
  path: SplitPath,
  ratio: number,
): TileNode | undefined {
  if (!layout || layout.kind === 'leaf') return layout
  if (path.length === 0) return { ...layout, ratio: clampRatio(ratio) }
  const [head, ...rest] = path
  if (head === 'first') return { ...layout, first: resizeSplit(layout.first, rest, ratio)! }
  return { ...layout, second: resizeSplit(layout.second, rest, ratio)! }
}

export function reconcileLayout(
  modules: WorkspaceModule[],
  layout: TileNode | undefined,
): TileNode | undefined {
  const openIds = new Set(modules.filter((m) => m.open && !m.minimized).map((m) => m.id))
  let next = layout
  for (const id of leafIds(next)) {
    if (!openIds.has(id)) next = removeTile(next, id)
  }
  for (const m of modules) {
    if (m.open && !m.minimized && !containsLeaf(next, m.id)) next = insertTile(next, m.id)
  }
  return next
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
    const layout = reconcileLayout(modules, data.workspace.layout)
    if (modules === data.workspace.modules && layout === data.workspace.layout) return data.workspace
    return { ...data.workspace, modules, ...(layout ? { layout } : {}) }
  }
  const thread = activeThread(data)
  const modules: WorkspaceModule[] = []
  let layout: TileNode | undefined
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
      if (open) layout = insertTile(layout, mod.id)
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
      if (open) layout = insertTile(layout, mod.id)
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
      if (open) layout = insertTile(layout, mod.id)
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
  const reconciled = reconcileLayout(bounded, layout)
  const focused = leafIds(reconciled)[0]
  return {
    modules: bounded,
    ...(reconciled ? { layout: reconciled } : {}),
    ...(focused ? { focused } : {}),
    ...(activeEntry?.text ? { status: activeEntry.text.slice(0, 1000) } : {}),
  }
}

export function withWorkspace(data: Subject, update: (ws: Workspace) => Workspace): Subject {
  const current = ensureWorkspace(data)
  const next = update(current)
  const modules = ensureFrames(next.modules)
  const layout = reconcileLayout(modules, next.layout)
  const focused =
    next.focused && modules.some((m) => m.id === next.focused && m.open && !m.minimized)
      ? next.focused
      : modules.find((m) => m.open && !m.minimized)?.id
  return {
    ...data,
    workspace: {
      modules,
      ...(layout ? { layout } : {}),
      ...(focused ? { focused } : {}),
      ...(next.status ? { status: next.status.slice(0, 1000) } : {}),
    },
  }
}

export function addModule(data: Subject, mod: WorkspaceModule, beside?: string): Subject {
  return withWorkspace(data, (ws) => {
    const existing = ws.modules.find((m) => m.id === mod.id)
    if (existing) {
      const updated = ws.modules.map((m) => (m.id === mod.id ? mod : m))
      const modules = mod.open && !mod.minimized && !mod.frame ? autoFitFrames(updated) : updated
      const layout = mod.open && !mod.minimized ? insertTile(ws.layout, mod.id, beside) : removeTile(ws.layout, mod.id)
      return { ...ws, modules, layout, focused: mod.open && !mod.minimized ? mod.id : ws.focused }
    }
    let modules = [...ws.modules, mod]
    if (modules.length > MAX_MODULES) {
      // Drop oldest closed modules first; never silently drop an open tile.
      const dropIndex = modules.findIndex((m) => !m.open)
      if (dropIndex >= 0) modules = [...modules.slice(0, dropIndex), ...modules.slice(dropIndex + 1)]
      else modules = modules.slice(-MAX_MODULES)
    }
    if (mod.open && !mod.minimized && !mod.frame) {
      // Auto-fit all visible modules cleanly so new windows never pile on top of existing ones.
      modules = autoFitFrames(modules)
    }
    const layout = mod.open && !mod.minimized ? insertTile(ws.layout, mod.id, beside) : ws.layout
    return { ...ws, modules, layout, focused: mod.open && !mod.minimized ? mod.id : ws.focused }
  })
}

export function openModule(data: Subject, moduleId: string, beside?: string): Subject {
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
    const layout = insertTile(ws.layout, moduleId, beside)
    return { ...ws, modules, layout, focused: moduleId }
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
    const layout = removeTile(ws.layout, moduleId)
    const nextFocus = ws.focused === moduleId ? modules.find((m) => m.open && !m.minimized)?.id : ws.focused
    return { ...ws, modules, layout, focused: nextFocus }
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
    const modules = ws.modules.map((m) => {
      if (m.id !== moduleId) return m
      const { minimized: _min, ...rest } = m
      return { ...rest, open: false }
    })
    const layout = removeTile(ws.layout, moduleId)
    return { ...ws, modules, layout }
  })
}

// Explicit deletion from history: removes the module permanently.
export function deleteModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const removed = ws.modules.find((m) => m.id === moduleId)
    const modules = ws.modules.filter((m) => m.id !== moduleId)
    const layout = removeTile(ws.layout, moduleId)
    const status =
      removed &&
      ws.status &&
      (removed.intro?.text === ws.status || removed.notes.some((n) => n.text === ws.status))
        ? undefined
        : ws.status
    return { ...ws, modules, layout, status }
  })
}

export function focusModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) =>
    ws.modules.some((m) => m.id === moduleId && m.open && !m.minimized) ? { ...ws, focused: moduleId } : ws,
  )
}

export function snapWorkspaceTile(
  data: Subject,
  movingId: string,
  targetId: string,
  zone: SnapZone,
): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    layout: snapTile(ws.layout, movingId, targetId, zone),
    focused: movingId,
  }))
}

export function resizeWorkspaceSplit(data: Subject, path: SplitPath, ratio: number): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    layout: resizeSplit(ws.layout, path, ratio),
  }))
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
    let sections = before.sections
    if (patch.sections) sections = patch.sections
    else if (patch.appendSections) sections = [...before.sections, ...patch.appendSections].slice(0, 24)
    next = { ...before, title, sections }
  } else if (before.kind === 'activity') {
    if (patch.tool) {
      const sameKind = patch.tool.kind === before.tool.kind
      const work = sameKind ? clampWorkForTool(patch.tool, before.work) : blankWork
      next = { ...before, title: patch.title ?? patch.tool.title, tool: patch.tool, work }
    } else if (patch.title) {
      next = { ...before, title }
    }
  } else if (before.kind === 'walkthrough') {
    if (patch.walkthrough) {
      const part = Math.min(before.part, patch.walkthrough.steps.length - 1)
      next = { ...before, title: patch.title ?? patch.walkthrough.title, walkthrough: patch.walkthrough, part }
    } else if (patch.title) {
      next = { ...before, title }
    }
  } else if (before.kind === 'document') {
    next = {
      ...before,
      title,
      page: patch.page !== undefined ? Math.max(1, Math.min(2000, patch.page)) : before.page,
    }
  }

  if (next === before) return { data, updated: false }
  const snapshot = before
  const updatedData = withWorkspace(data, (w) => ({
    ...w,
    modules: w.modules.map((m) => (m.id === patch.moduleId ? next : m)),
  }))
  return {
    data: updatedData,
    updated: true,
    undo: (live) =>
      withWorkspace(live, (w) => ({
        ...w,
        modules: w.modules.map((m) => (m.id === snapshot.id ? snapshot : m)),
      })),
  }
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
  beside?: string,
): { data: Subject; moduleId: string } {
  const ws = ensureWorkspace(data)
  const existing = ws.modules.find((m) => m.kind === 'document' && m.sourceId === source.id)
  if (existing && existing.kind === 'document') {
    let next = openModule(data, existing.id, beside)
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
  return { data: addModule(data, mod, beside), moduleId }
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
    sections: sheet.sections.map((s, i) => ({ ...s, id: s.id ?? `s${i + 1}` })),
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
): WorkspaceModule {
  return {
    id,
    kind: 'activity',
    open: true,
    title: tool.title,
    ...(topicId ? { topicId } : {}),
    createdAt: now,
    origin,
    refs,
    tool,
    work: blankWork,
    notes: [],
    ...(entryIndex !== undefined ? { entryIndex } : {}),
  }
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
    return {
      moduleId: mod.id,
      moduleKind: 'reference',
      title: mod.title,
      sections: mod.sections.map((s, i) => ({
        index: i + 1,
        ...(s.id ? { id: s.id } : {}),
        ...(s.heading ? { heading: s.heading } : {}),
        body: s.body.slice(0, 600),
      })),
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

export function referenceSectionSummary(sections: ReferenceSection[]) {
  return sections.map((s) => [s.heading, s.body].filter(Boolean).join(': ')).join('\n')
}
