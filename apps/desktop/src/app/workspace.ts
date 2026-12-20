import {
  activity,
  blankWork,
  deskSideLimit,
  workMatchesTool,
  type Activity,
  type AnchorTarget,
  type BeatBlock,
  type BeatWork,
  type DeskSplit,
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
import { sittingAllows } from '../learning'
import { beatBlockKey, focusChecks } from './beat'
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

const MAX_MODULES = 80
const MAX_NOTES = 16
const MAX_FOCUS_BODY = 6000
const PAD_X = 0.018
const PAD_TOP = 0.02
const PAD_BOTTOM = 0.105
const GAP_X = 0.018
const GAP_Y = 0.022

export const round4 = (n: number) => Math.round(n * 10000) / 10000

// Learner-sized splits stay within bounds that keep both columns usable at the smallest
// free-mode desk (900 px), and stacked side cards keep at least a readable share of height.
export const DESK = {
  d: 0.61, // default main share
  p: 0.5, // default for two plain cards
  lo: 0.35,
  hi: 0.65,
  s: 0.22, // minimum side-card share
  st: 0.02, // keyboard step
  w: round4(1 - PAD_X * 2 - GAP_X),
  h: round4(1 - PAD_TOP - PAD_BOTTOM),
  gy: GAP_Y,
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

// At most this many cards stack beside the main card; older ones go to the Shelf.
const MAX_SIDE_CARDS = 3

const visibleOf = (modules: WorkspaceModule[]) => modules.filter((m) => m.open && !m.minimized)

// The card that takes the left of the desk: the newest primary Beat, or with three or more cards
// and no Beat, the one that has been on the desk longest. Two plain cards share the desk evenly.
function mainCard(visible: WorkspaceModule[]): WorkspaceModule | undefined {
  return [...visible].reverse().find(isPrimaryBeat) ?? (visible.length >= 3 ? visible[0] : undefined)
}

export const clampDeskMain = (share: number) => round4(Math.min(DESK.hi, Math.max(DESK.lo, share)))

export const sideShareFloor = (count: number) => (count ? Math.min(DESK.s, 1 / count) : 0)

function sideShares(count: number, stored?: number[]): number[] {
  if (!count) return []
  const floor = sideShareFloor(count)
  const raw = Array.from({ length: count }, (_, i) => {
    const value = stored?.[i]
    return value !== undefined && Number.isFinite(value) && value >= 0 ? value : 1
  })
  if (!raw.some((value) => value > 0)) raw.fill(1)
  if (floor * count >= 1) return raw.map(() => floor)
  // Water-filling projection: pin shares under the floor, redistribute the rest proportionally.
  const pinned = raw.map(() => false)
  let shares = raw
  for (let pass = 0; pass < count; pass++) {
    const mass = 1 - floor * pinned.filter(Boolean).length
    const total = raw.reduce((sum, value, i) => (pinned[i] ? sum : sum + value), 0)
    let changed = false
    shares = raw.map((value, i) => {
      if (pinned[i]) return floor
      const share = (mass * value) / total
      if (share < floor - 1e-12) {
        pinned[i] = true
        changed = true
      }
      return share
    })
    if (!changed) break
  }
  const rounded = shares.map((share) => Math.max(floor, round4(share)))
  // Rounding can leave the stack a hair short of full: the largest share takes the difference.
  const largest = rounded.indexOf(Math.max(...rounded))
  rounded[largest] = round4(rounded[largest]! + 1 - rounded.reduce((sum, share) => sum + share, 0))
  return rounded
}

// The two-column desk arrangement: the primary (Beat) card on the left and side cards stacked
// on the right. Proportions fall back to ~60/38 (halves for two plain cards) until the learner
// moves a divider. A lone card has no columns.
export function deskLayout(modules: WorkspaceModule[], split?: DeskSplit) {
  const visible = visibleOf(modules)
  if (visible.length < 2) return
  const main = mainCard(visible)
  const left = main ?? visible[0]!
  const ids = visible.filter((m) => m.id !== left.id).map((m) => m.id)
  const def = main ? DESK.d : DESK.p
  const share = clampDeskMain(split?.main ?? def)
  const shares = sideShares(ids.length, split?.sides)
  return {
    left: left.id,
    ids,
    main: share,
    shares,
    split: { main: share, sides: shares } as DeskSplit,
    def,
  }
}

// The desk lays itself out; learners never drag, snap or freely resize cards, though they can
// resize the column and side-card dividers (proportions arrive via `split`). A lone card sits
// in the centre. Otherwise the primary card sits on the left and the rest stack on the right
// in the order they arrived. Only open, unminimized cards get a frame.
export function autoFitFrames(modules: WorkspaceModule[], split?: DeskSplit): WorkspaceModule[] {
  const visible = visibleOf(modules)
  const n = visible.length
  if (n === 0) return modules

  const usableW = 1 - PAD_X * 2
  const usableH = round4(1 - PAD_TOP - PAD_BOTTOM)
  const frames = new Map<string, ModuleFrame>()
  if (n === 1) {
    const only = visible[0]!
    const w = only.kind === 'activity' && only.tool.kind === 'beat' ? 0.76 : isWideKind(only) ? 0.72 : 0.62
    const h = only.kind === 'activity' && only.tool.kind === 'beat' ? 0.83 : isWideKind(only) ? 0.82 : 0.8
    frames.set(only.id, { x: round4((1 - w) / 2), y: w === 0.62 ? 0.03 : 0.025, w, h })
  } else {
    const layout = deskLayout(modules, split)!
    const mainW = round4((usableW - GAP_X) * layout.main)
    const sideW = round4(usableW - GAP_X - mainW)
    const sideX = round4(PAD_X + mainW + GAP_X)
    frames.set(layout.left, { x: PAD_X, y: PAD_TOP, w: mainW, h: usableH })
    const sideSpace = usableH - GAP_Y * (layout.ids.length - 1)
    let y = PAD_TOP
    layout.ids.forEach((id, i) => {
      const h = round4(sideSpace * layout.shares[i]!)
      frames.set(id, { x: sideX, y: round4(y), w: sideW, h })
      y += h + GAP_Y
    })
  }

  return modules.map((m) => {
    const f = frames.get(m.id)
    return f ? { ...m, frame: f } : m
  })
}

// Keeps the side column readable: when a card arrives or comes back, the oldest other side card
// closes into History (keeping its state). The card just asked for is never the one closed.
function tuckOverflow(modules: WorkspaceModule[], keepId: string): WorkspaceModule[] {
  const visible = visibleOf(modules)
  const main = mainCard(visible)
  const sides = visible.filter((m) => m.id !== main?.id)
  const extra = sides.length - MAX_SIDE_CARDS
  if (extra <= 0) return modules
  const tuck = new Set(sides.filter((m) => m.id !== keepId).slice(0, extra).map((m) => m.id))
  return modules.map((m) => {
    if (!tuck.has(m.id)) return m
    const { minimized: _min, ...rest } = m
    return { ...rest, open: false }
  })
}

export function legacyModuleId(entryIndex: number, suffix: 'tool' | 'help' | 'walk' | 'note' = 'tool') {
  return `legacy-${entryIndex}-${suffix}`
}

export function isVisualCompanion(tool: Activity): boolean {
  return tool.kind === 'canvas' || tool.kind === 'plot' || tool.kind === 'ode' || tool.kind === 'diagram'
}

function initialCompanionWork(tool: Activity, wt: Walkthrough, seed?: Work): Work {
  const base = seed && workMatchesTool(tool, seed) ? seed : blankWork
  const step0 = wt.steps[0]
  if (tool.kind === 'canvas' && step0?.at !== undefined && step0.at >= tool.control.min && step0.at <= tool.control.max) {
    return { ...base, value: step0.at }
  }
  return base
}

// Lazily derive a tiled workspace from an existing subject that has no workspace yet.
export function ensureWorkspace(data: Subject): Workspace {
  if (data.workspace) {
    const modules = autoFitFrames(data.workspace.modules, data.workspace.split)
    return modules === data.workspace.modules ? data.workspace : { ...data.workspace, modules }
  }
  const thread = activeThread(data)
  const modules: WorkspaceModule[] = []
  const activeEntry = thread.entries[thread.current]

  // Include all historical tools/walkthroughs/insights as closed modules except the active desk items.
  thread.entries.forEach((entry, index) => {
    const hasOpenWalk = !!entry.walkthrough && !entry.methodClosed
    const demoTool =
      entry.help?.action.kind === 'demonstrate' && isVisualCompanion(entry.help.action.tool)
        ? entry.help.action.tool
        : undefined
    const pairedDemo = hasOpenWalk && !!demoTool
    const pairedTool = hasOpenWalk && !pairedDemo && !!entry.tool && isVisualCompanion(entry.tool)
    if (entry.tool && !pairedTool) {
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
    if (hasOpenWalk && entry.walkthrough) {
      const activeMethod = activeWalkthrough(thread)
      const activeDemo = activeExplanation(thread)
      const open = activeMethod === entry || (pairedDemo && activeDemo?.entry === entry) || (pairedTool && index === thread.current)
      const companion = pairedDemo ? demoTool : pairedTool ? entry.tool : undefined
      const part = entry.methodPart ?? 0
      const companionWork = companion
        ? (() => {
            const base = workMatchesTool(companion, entry.work) ? entry.work : blankWork
            const step = entry.walkthrough!.steps[Math.min(part, entry.walkthrough!.steps.length - 1)]
            if (companion.kind === 'canvas' && step?.at !== undefined && step.at >= companion.control.min && step.at <= companion.control.max) {
              return { ...base, value: step.at }
            }
            return base
          })()
        : undefined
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
        part,
        ...(companion ? { companion, companionWork } : {}),
        notes: [],
        entryIndex: index,
      }
      modules.push(mod)
    }
    if (entry.help && entry.help.action.kind === 'demonstrate' && !pairedDemo) {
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

  const bounded = autoFitFrames(modules.slice(-MAX_MODULES))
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
  // Every change re-lays out the desk with the learner's chosen proportions, so opening,
  // closing or minimizing a card never snaps the split back to defaults.
  const modules = autoFitFrames(next.modules, next.split)
  const focused =
    next.focused && modules.some((m) => m.id === next.focused && m.open && !m.minimized)
      ? next.focused
      : modules.find((m) => m.open && !m.minimized)?.id
  return {
    ...data,
    workspace: {
      modules,
      ...(next.split ? { split: next.split } : {}),
      ...(focused ? { focused } : {}),
      ...(next.status ? { status: next.status.slice(0, 1000) } : {}),
      ...(next.bankFold ? { bankFold: next.bankFold } : {}),
    },
  }
}

// A legacy desk can hold more side cards than the stored split allows; keep the first ones.
const storable = (split: DeskSplit): DeskSplit =>
  split.sides ? { ...split, sides: split.sides.slice(0, deskSideLimit) } : split

// Saves the learner's divider proportions, clamped to usable bounds and normalized for the
// cards currently on the desk.
export function setDeskSplit(data: Subject, split: DeskSplit): Subject {
  return withWorkspace(data, (ws) => ({
    ...ws,
    split: storable(deskLayout(ws.modules, split)?.split ?? { main: clampDeskMain(split.main ?? DESK.d) }),
  }))
}

export function hasLearnerState(m: WorkspaceModule) {
  if (m.notes.length || m.chat?.length) return true
  if (m.kind === 'activity') return JSON.stringify(m.work) !== JSON.stringify(blankWork)
  return m.kind === 'walkthrough' && m.part > 0
}

export function addModule(data: Subject, mod: WorkspaceModule): Subject {
  return withWorkspace(data, (ws) => {
    const existing = ws.modules.find((m) => m.id === mod.id)
    if (existing) {
      const updated = ws.modules.map((m) => (m.id === mod.id ? mod : m))
      const modules = mod.open && !mod.minimized ? tuckOverflow(updated, mod.id) : updated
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
            const { minimized: _min, ...rest } = m
            return { ...rest, open: false }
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
    if (mod.open && !mod.minimized) modules = tuckOverflow(modules, mod.id)
    return { ...ws, modules, focused: mod.open && !mod.minimized ? mod.id : ws.focused }
  })
}

export function openModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const target = ws.modules.find((m) => m.id === moduleId)
    if (!target) return ws
    if (target.open && !target.minimized) return { ...ws, focused: moduleId }
    // A card coming back returns to its place in the order, so the desk looks as it did.
    const modules = ws.modules.map((m) => {
      if (m.id !== moduleId) return m
      const { minimized: _min, ...rest } = m
      return { ...rest, open: true }
    })
    return { ...ws, modules: tuckOverflow(modules, moduleId), focused: moduleId }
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

function gatedReveal(
  data: Subject,
  update: (ws: Workspace) => Workspace,
): { data: Subject; reason?: string } {
  const permission = sittingAllows(data, 'reveal')
  return permission.allowed ? { data: withWorkspace(data, update) } : { data, reason: permission.refusal }
}

export function revealModuleIntroSpoiler(data: Subject, moduleId: string) {
  return gatedReveal(data, (ws) => ({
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

// Restores a minimized (or closed) module; the desk lays out again around it.
export function restoreModule(data: Subject, moduleId: string): Subject {
  return openModule(data, moduleId)
}

// Non-destructive: closes the module from the desk while keeping it in History/Notebook.
export function closeModule(data: Subject, moduleId: string): Subject {
  return withWorkspace(data, (ws) => {
    const closing = ws.modules.find((m) => m.id === moduleId)
    const modules = ws.modules.map((m) => {
      if (m.id !== moduleId) return m
      const { minimized: _min, ...rest } = m
      return { ...rest, open: false }
    })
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

// A Beat work change that pastes a help state in (hint, walkthrough, reveal, variant) is a
// help write. The desk itself is never locked; only these writes are gated during a sitting.
function beatWorkAddsHelp(before: Work, after: Work): boolean {
  if (!before.shown && after.shown) return true
  const a = before.beat ?? { stage: 0 }
  const b = after.beat ?? { stage: 0 }
  const help = ['hints', 'walkthroughOpen', 'walkthroughSeen', 'milestoneRevealed', 'variantIndex'] as const
  if (help.some((field) => JSON.stringify(a[field] ?? null) !== JSON.stringify(b[field] ?? null))) return true
  return Object.entries(b.completed ?? {}).some(
    ([key, status]) => a.completed?.[key] !== status && (status === 'revealed' || status === 'assisted'),
  )
}

// Steps and cards keep a revealed answer on the current work or, once the learner moves on,
// on that step's saved response. A write reveals an answer when it adds a newly shown step.
function revealedSteps(work: Work): Set<number> {
  const revealed = new Set<number>()
  if (work.shown) revealed.add(work.index)
  for (const [step, response] of Object.entries(work.responses ?? {})) {
    if (response.shown) revealed.add(Number(step))
  }
  return revealed
}

function nonBeatWorkAddsReveal(before: Work, after: Work): boolean {
  const was = revealedSteps(before)
  return [...revealedSteps(after)].some((step) => !was.has(step))
}

// Per-module state updates: strictly isolated to the addressed moduleId.
export function updateModuleWork(data: Subject, moduleId: string, work: Work): Subject {
  const current = ensureWorkspace(data).modules.find((m) => m.id === moduleId)
  if (current?.kind === 'activity' && !sittingAllows(data, 'evidence').allowed) {
    const addsHelp =
      current.tool.kind === 'beat'
        ? beatWorkAddsHelp(current.work, work)
        : nonBeatWorkAddsReveal(current.work, work)
    if (addsHelp) return data
  }
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => (m.id === moduleId && m.kind === 'activity' ? { ...m, work } : m)),
  }))
}

export function updateModulePart(data: Subject, moduleId: string, part: number): Subject {
  if (!sittingAllows(data, 'walkthrough').allowed) return data
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => {
      if (m.id !== moduleId || m.kind !== 'walkthrough') return m
      const nextPart = Math.max(0, Math.min(part, m.walkthrough.steps.length - 1))
      const step = m.walkthrough.steps[nextPart]
      let companionWork = m.companionWork
      if (
        m.companion?.kind === 'canvas' &&
        step?.at !== undefined &&
        step.at >= m.companion.control.min &&
        step.at <= m.companion.control.max
      ) {
        companionWork = { ...(companionWork ?? blankWork), value: step.at }
      }
      return { ...m, part: nextPart, ...(companionWork ? { companionWork } : {}) }
    }),
  }))
}

export function updateModuleCompanionWork(data: Subject, moduleId: string, nextWork: Work): Subject {
  if (!sittingAllows(data, 'walkthrough').allowed) return data
  return withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) =>
      m.id === moduleId && m.kind === 'walkthrough' && m.companion && workMatchesTool(m.companion, nextWork)
        ? { ...m, companionWork: nextWork }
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

export function revealModuleNoteSpoiler(data: Subject, moduleId: string, noteId: string) {
  return gatedReveal(data, (ws) => ({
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

/**
 * Replace single blocks of a Beat in place. Every named stage and block must exist, or nothing
 * changes. Keys are positional, so the learner's progress on a replaced block (and its
 * milestones) is cleared and every other block keeps its own.
 */
function editBeatBlocks(
  tool: Activity,
  work: Work,
  edits: NonNullable<ModuleUpdate['blocks']>,
): { tool: Activity; work: Work } | undefined {
  if (tool.kind !== 'beat') return undefined
  let stages = tool.stages
  const replaced: string[] = []
  for (const e of edits) {
    const s = stages.findIndex((st) => st.id === e.stage)
    const stage = stages[s]
    if (!stage) return undefined
    const b = typeof e.block === 'number' ? e.block - 1 : stage.blocks.findIndex((bl) => 'id' in bl && bl.id === e.block)
    const old = stage.blocks[b]
    if (!old) return undefined
    // The same kind of block keeps its id, so the teacher can keep naming it.
    const keepId = old.kind === e.with.kind && 'id' in old && old.id && !('id' in e.with && e.with.id) ? { id: old.id } : {}
    const block = { ...e.with, ...keepId } as BeatBlock
    stages = stages.map((st, i) => (i === s ? { ...st, blocks: st.blocks.map((bl, j) => (j === b ? block : bl)) } : st))
    replaced.push(beatBlockKey(s, b))
  }
  const parsed = activity.safeParse({ ...tool, stages })
  if (!parsed.success) return undefined
  const bw = work.beat
  if (!bw) return { tool: parsed.data, work }
  const clears = (k: string) => replaced.some((r) => k === r || k.startsWith(r + ':'))
  const cleaned: Record<string, unknown> = { ...bw }
  for (const [field, value] of Object.entries(bw)) {
    if (value && typeof value === 'object' && !Array.isArray(value))
      cleaned[field] = Object.fromEntries(Object.entries(value).filter(([k]) => !clears(k)))
  }
  return { tool: parsed.data, work: { ...work, beat: cleaned as BeatWork } }
}

export function applyModuleUpdate(
  data: Subject,
  patch: ModuleUpdate,
): { data: Subject; updated: boolean; undo?: (live: Subject) => Subject; reason?: string } {
  const permission = sittingAllows(data, 'teacher-check')
  if (!permission.allowed) return { data, updated: false, reason: permission.refusal }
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
    } else if (patch.blocks) {
      const edited = editBeatBlocks(before.tool, before.work, patch.blocks)
      if (!edited) return { data, updated: false }
      next = { ...before, title, tool: edited.tool, work: edited.work }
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

  if (next === before || JSON.stringify(next) === JSON.stringify(before)) return { data, updated: false }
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
  // One bound for both paths: a source chip or a saved view can ask for any page, and the
  // card must never sit past the reader's own cap.
  const bounded = Math.max(1, Math.min(2000, Math.round(page)))
  const existing = ws.modules.find((m) => m.kind === 'document' && m.sourceId === source.id)
  if (existing && existing.kind === 'document') {
    let next = openModule(data, existing.id)
    if (bounded !== existing.page) next = updateModuleDocument(next, existing.id, { page: bounded })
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
    page: bounded,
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

export const BANK_MODULE_TITLE = 'Bank'
export const BANK_MODULE_ID = 'bank'

export function isBankModule(mod: WorkspaceModule): mod is Extract<WorkspaceModule, { kind: 'reference' }> & { bankModule: true } {
  return mod.kind === 'reference' && mod.bankModule === true
}

function bankModuleId(modules: WorkspaceModule[]): string {
  const used = new Set(modules.map((m) => m.id))
  if (!used.has(BANK_MODULE_ID)) return BANK_MODULE_ID
  let n = 1
  while (used.has(`${BANK_MODULE_ID}-${n}`)) n++
  return `${BANK_MODULE_ID}-${n}`
}

// Add to bank shows its entry in the subject's one Bank module. Existing modules open,
// restore from the shelf and come to the front; otherwise one is created.
// Carries a source module's provenance onto the one Bank module, whether that module is
// being created or was already on the desk. Identity is preserved when nothing changes.
function sourceMetadata(source: WorkspaceModule | undefined) {
  if (!source) return undefined
  const refs = [...new Map(source.refs.map((r) => [JSON.stringify(r), r])).values()].slice(0, 8)
  const sourceIds = source.sourceIds?.slice(0, 2000)
  if (!refs.length && !source.library && !sourceIds?.length && !source.topicId) return undefined
  return {
    refs,
    ...(source.library ? { library: true } : {}),
    ...(sourceIds?.length ? { sourceIds } : {}),
    ...(source.topicId ? { topicId: source.topicId } : {}),
  }
}

export function ensureBankModule(
  data: Subject,
  now: number,
  source?: WorkspaceModule,
  open = true,
): { data: Subject; moduleId: string } {
  const ws = ensureWorkspace(data)
  const existing = ws.modules.find(isBankModule)
  const meta = sourceMetadata(source)
  if (existing) {
    let next = data
    if (open && (!existing.open || existing.minimized)) next = openModule(next, existing.id)
    else if (open && ensureWorkspace(next).focused !== existing.id) next = focusModule(next, existing.id)
    if (meta) {
      const live = ensureWorkspace(next).modules.find((m) => m.id === existing.id && m.kind === 'reference')
      if (live && live.kind === 'reference') {
        const uniqueRefs = [...new Map([...live.refs, ...meta.refs].map((r) => [JSON.stringify(r), r])).values()].slice(0, 8)
        const uniqueSources = [...new Set([...(live.sourceIds ?? []), ...(meta.sourceIds ?? [])])].slice(0, 2000)
        const refsChanged = JSON.stringify(uniqueRefs) !== JSON.stringify(live.refs)
        const sourcesChanged = JSON.stringify(uniqueSources) !== JSON.stringify(live.sourceIds ?? [])
        const addsLibrary = !!meta.library && !live.library
        const addsTopic = !!meta.topicId && !live.topicId
        if (refsChanged || sourcesChanged || addsLibrary || addsTopic) {
          next = withWorkspace(next, (w) => ({
            ...w,
            modules: w.modules.map((m) => {
              if (m.id !== existing.id || m.kind !== 'reference') return m
              return {
                ...m,
                ...(meta.library ? { library: true } : {}),
                ...(uniqueSources.length ? { sourceIds: uniqueSources } : {}),
                ...(uniqueRefs.length ? { refs: uniqueRefs } : {}),
                ...(!m.topicId && meta.topicId ? { topicId: meta.topicId } : {}),
              }
            }),
          }))
        }
      }
    }
    return { data: next, moduleId: existing.id }
  }
  const id = bankModuleId(ws.modules)
  const base: WorkspaceModule = {
    id,
    kind: 'reference',
    open,
    title: BANK_MODULE_TITLE,
    ...(meta?.topicId ? { topicId: meta.topicId } : {}),
    createdAt: now,
    origin: 'local',
    refs: meta?.refs ?? [],
    sections: [{ id: 's1', body: 'Formulas, tables, definitions and rules you keep with Add to bank.' }],
    notes: [],
    bankModule: true,
    ...(meta?.library ? { library: true } : {}),
    ...(meta?.sourceIds?.length ? { sourceIds: meta.sourceIds } : {}),
  }
  return { data: addModule(data, base), moduleId: id }
}

// Compatibility shim for the Add to bank call sites that used to stack a new reference card
// per block. `pinBlockAsReference` no longer creates a pin-* reference card; it only ensures
// and opens the subject's one Bank module (carrying the source module's provenance) and
// ignores the old title/sections arguments. New code should call ensureBankModule directly.
export function pinBlockAsReference(
  data: Subject,
  sourceModuleId: string,
  _title: string,
  _sections: ReferenceSection[],
  now: number,
  _topicId?: string,
): { data: Subject; moduleId: string } {
  const sourceMod = ensureWorkspace(data).modules.find((m) => m.id === sourceModuleId)
  return ensureBankModule(data, now, sourceMod)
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
  extra?: {
    role?: 'primary' | 'detour' | 'saved-detour'
    originModuleId?: string
    originLabel?: string
    companion?: Activity
    companionWork?: Work
  },
): WorkspaceModule {
  const companion = extra?.companion
  const companionWork = companion ? initialCompanionWork(companion, wt, extra?.companionWork) : undefined
  return {
    id,
    kind: 'walkthrough',
    open: true,
    title: wt.title,
    ...(extra?.role ? { role: extra.role } : {}),
    ...(extra?.originModuleId ? { originModuleId: extra.originModuleId } : {}),
    ...(extra?.originLabel ? { originLabel: extra.originLabel } : {}),
    ...(topicId ? { topicId } : {}),
    createdAt: now,
    origin,
    refs,
    walkthrough: wt,
    part: 0,
    ...(companion ? { companion, companionWork } : {}),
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
    const stepTargets = mod.walkthrough.steps.map((_, i) => i + 1)
    if (!mod.companion) return stepTargets
    const seen = new Set<AnchorTarget>(stepTargets)
    for (const t of targets({ tool: mod.companion, work: mod.companionWork ?? blankWork }).keys()) seen.add(t)
    return [...seen]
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
    const base = shareFocus(mod.tool, mod.work, focusChecks) ?? {}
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
    const companionFocus = mod.companion
      ? shareFocus(mod.companion, mod.companionWork ?? blankWork, focusChecks)
      : undefined
    return {
      moduleId: mod.id,
      moduleKind: 'walkthrough',
      view: 'walkthrough',
      part: part + 1,
      walkthrough: step.held
        ? {
            title: mod.walkthrough.title,
            part: part + 1,
            total: mod.walkthrough.steps.length,
            held: true,
          }
        : {
            title: mod.walkthrough.title,
            part: part + 1,
            total: mod.walkthrough.steps.length,
            how: step.how,
            why: step.why,
          },
      ...(companionFocus ? { companion: companionFocus } : {}),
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
