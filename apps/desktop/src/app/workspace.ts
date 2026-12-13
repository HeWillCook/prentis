import {
  blankWork,
  type Activity,
  type AnchorTarget,
  type DocumentRef,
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
export type SplitPath = ('first' | 'second')[]

const MIN_RATIO = 0.22
const MAX_RATIO = 0.78
const MAX_MODULES = 80
const MAX_NOTES = 16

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
  const openIds = new Set(modules.filter((m) => m.open).map((m) => m.id))
  let next = layout
  for (const id of leafIds(next)) {
    if (!openIds.has(id)) next = removeTile(next, id)
  }
  for (const m of modules) {
    if (m.open && !containsLeaf(next, m.id)) next = insertTile(next, m.id)
  }
  return next
}

export function legacyModuleId(entryIndex: number, suffix: 'tool' | 'help' | 'walk' | 'note' = 'tool') {
  return `legacy-${entryIndex}-${suffix}`
}

// Lazily derive a tiled workspace from an existing subject that has no workspace yet.
export function ensureWorkspace(data: Subject): Workspace {
  if (data.workspace) {
    const layout = reconcileLayout(data.workspace.modules, data.workspace.layout)
    if (layout === data.workspace.layout) return data.workspace
    return { ...data.workspace, layout }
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

  const bounded = modules.slice(-MAX_MODULES)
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
  const layout = reconcileLayout(next.modules, next.layout)
  const focused =
    next.focused && next.modules.some((m) => m.id === next.focused && m.open)
      ? next.focused
      : leafIds(layout)[0]
  return {
    ...data,
    workspace: {
      modules: next.modules,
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
      const modules = ws.modules.map((m) => (m.id === mod.id ? mod : m))
      const layout = mod.open ? insertTile(ws.layout, mod.id, beside) : removeTile(ws.layout, mod.id)
      return { ...ws, modules, layout, focused: mod.open ? mod.id : ws.focused }
    }
    let modules = [...ws.modules, mod]
    if (modules.length > MAX_MODULES) {
      // Drop oldest closed modules first; never silently drop an open tile.
      const dropIndex = modules.findIndex((m) => !m.open)
      if (dropIndex >= 0) modules = [...modules.slice(0, dropIndex), ...modules.slice(dropIndex + 1)]
      else modules = modules.slice(-MAX_MODULES)
    }
    const layout = mod.open ? insertTile(ws.layout, mod.id, beside) : ws.layout
    return { ...ws, modules, layout, focused: mod.open ? mod.id : ws.focused }
  })
}

export function openModule(data: Subject, moduleId: string, beside?: string): Subject {
  return withWorkspace(data, (ws) => {
    if (!ws.modules.some((m) => m.id === moduleId)) return ws
    const modules = ws.modules.map((m) => (m.id === moduleId ? { ...m, open: true } : m))
    const layout = insertTile(ws.layout, moduleId, beside)
    return { ...ws, modules, layout, focused: moduleId }
  })
}

// Non-destructive: closes the tile on the desk while keeping the module in history.
export function closeModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const modules = ws.modules.map((m) => (m.id === moduleId ? { ...m, open: false } : m))
    const layout = removeTile(ws.layout, moduleId)
    return { ...ws, modules, layout }
  })
}

// Explicit deletion from history: removes the module permanently.
export function deleteModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const modules = ws.modules.filter((m) => m.id !== moduleId)
    const layout = removeTile(ws.layout, moduleId)
    return { ...ws, modules, layout }
  })
}

export function focusModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) =>
    ws.modules.some((m) => m.id === moduleId && m.open) ? { ...ws, focused: moduleId } : ws,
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
