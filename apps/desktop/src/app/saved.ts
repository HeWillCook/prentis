import { savedLimit, type SavedArtifact, type Subject, type WorkspaceModule } from '../contracts'
import {
  addModule,
  createActivityModule,
  createReferenceModule,
  createWalkthroughModule,
  ensureWorkspace,
  hasLearnerState,
  openModule,
  withWorkspace,
} from './workspace'

// Saving is the learner's explicit act. It copies what an item is, never the work done in it.
// Only the learner names, renames or removes a saved item; teacher replies never reach this list.

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function kindLabel(mod: Pick<WorkspaceModule, 'kind'> & { tool?: { kind: string; archetype?: string } }) {
  if (mod.kind === 'walkthrough') return 'walkthrough'
  if (mod.kind === 'reference') return 'reference sheet'
  if (mod.kind === 'document') return 'file'
  switch (mod.tool?.kind) {
    case 'beat':
      return (mod.tool.archetype ?? 'learning') + ' beat'
    case 'steps':
      return 'practice'
    case 'cards':
      return 'flashcards'
    case 'canvas':
      return 'visual'
    case 'ode':
      return 'ODE explorer'
    default:
      return mod.tool?.kind ?? 'activity'
  }
}

export function savedItems(data: Subject): SavedArtifact[] {
  return data.saved ?? []
}

function topicName(data: Subject, topicId?: string) {
  if (!topicId) return undefined
  return (
    data.journey?.steps.find((s) => s.id === topicId)?.topic ??
    data.journey?.archived.find((s) => s.id === topicId)?.name
  )
}

const clip = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, 120)

// A name the learner can tell apart in search: what it is about, what kind of thing it is,
// and only when that is already taken, the topic or the learner's day ("YYYY-MM-DD") it was saved.
export function suggestSavedName(data: Subject, mod: WorkspaceModule, day = '') {
  const title = clip(mod.title) || 'Untitled'
  const label = kindLabel(mod)
  const base = title.toLowerCase().includes(label.toLowerCase()) ? title : `${title} · ${label}`
  const taken = new Set(savedItems(data).map((i) => i.name.toLowerCase()))
  const free = (name: string) => !taken.has(name.toLowerCase())
  if (free(base)) return clip(base)
  const topic = topicName(data, mod.topicId)
  if (topic && free(`${base} · ${topic}`)) return clip(`${base} · ${topic}`)
  const [, month, date] = /^\d{4}-(\d{2})-(\d{2})$/.exec(day) ?? []
  const dated = month ? `${base} · ${months[Number(month) - 1]} ${Number(date)}` : base
  if (free(dated)) return clip(dated)
  for (let n = 2; ; n++) if (free(`${dated} (${n})`)) return clip(`${dated} (${n})`)
}

export function isPracticeCopy(mod: WorkspaceModule) {
  return mod.role === 'detour' || mod.role === 'saved-detour' || !!mod.savedId
}

export function savedFor(data: Subject, mod: WorkspaceModule) {
  return savedItems(data).find((i) => i.id === mod.savedId || i.from === mod.id)
}

function definition(mod: WorkspaceModule) {
  if (mod.kind === 'activity') return { kind: 'activity' as const, tool: mod.tool }
  if (mod.kind === 'walkthrough')
    return { kind: 'walkthrough' as const, walkthrough: mod.walkthrough, ...(mod.companion ? { companion: mod.companion } : {}) }
  if (mod.kind === 'reference') return { kind: 'reference' as const, sections: mod.sections }
  return undefined
}

export type SaveResult =
  | { status: 'saved'; data: Subject; item: SavedArtifact }
  | { status: 'exists'; data: Subject; item: SavedArtifact }
  | { status: 'upload' | 'missing' | 'full'; data: Subject }

export function saveModule(data: Subject, moduleId: string, now: number, name?: string, day = ''): SaveResult {
  const mod = ensureWorkspace(data).modules.find((m) => m.id === moduleId)
  if (!mod) return { status: 'missing', data }
  const existing = savedFor(data, mod)
  if (existing) return { status: 'exists', data, item: existing }
  const def = definition(mod)
  if (!def) return { status: 'upload', data }
  const list = savedItems(data)
  if (list.length >= savedLimit) return { status: 'full', data }
  let id = 'sv' + now.toString(36)
  while (list.some((i) => i.id === id)) id += 'x'
  const item = {
    id,
    name: clip(name ?? '') || suggestSavedName(data, mod, day),
    savedAt: now,
    from: mod.id,
    ...(mod.topicId ? { topicId: mod.topicId } : {}),
    origin: mod.origin,
    refs: mod.refs,
    ...(mod.library ? { library: true } : {}),
    ...(mod.sourceIds?.length ? { sourceIds: mod.sourceIds } : {}),
    ...(mod.chat?.length ? { chat: mod.chat } : {}),
    ...def,
  } as SavedArtifact
  return { status: 'saved', data: { ...data, saved: [...list, item] }, item }
}

export function renameSaved(data: Subject, savedId: string, name: string): Subject {
  const clean = clip(name)
  if (!clean || !savedItems(data).some((i) => i.id === savedId)) return data
  const renamed = { ...data, saved: savedItems(data).map((i) => (i.id === savedId ? { ...i, name: clean } : i)) }
  // Its practice copies carry the same name, so a search for the new name finds a card that shows it.
  if (!ensureWorkspace(data).modules.some((m) => m.savedId === savedId)) return renamed
  return withWorkspace(renamed, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => (m.savedId === savedId ? { ...m, title: clean } : m)),
  }))
}

// Removing forgets the saved definition. Copies already on the desk and History stay.
export function removeSaved(data: Subject, savedId: string): Subject {
  return { ...data, saved: savedItems(data).filter((i) => i.id !== savedId) }
}

// Opens a fresh practice copy, or focuses the copy already on the desk. No teacher request.
export function openSaved(data: Subject, savedId: string, now: number): { data: Subject; moduleId: string } | undefined {
  const item = savedItems(data).find((i) => i.id === savedId)
  if (!item) return undefined
  const copies = ensureWorkspace(data).modules.filter((m) => m.savedId === savedId)
  // Focus a copy on the desk, or bring back a closed one nobody worked in, before making another.
  const reuse = copies.find((m) => m.open) ?? copies.find((m) => !hasLearnerState(m))
  if (reuse) return { data: openModule(data, reuse.id), moduleId: reuse.id }
  const moduleId = `sv-${savedId}-${now.toString(36)}`.slice(0, 64)
  const base =
    item.kind === 'activity'
      ? createActivityModule(moduleId, item.tool, now, item.refs, item.origin, item.topicId)
      : item.kind === 'walkthrough'
        ? createWalkthroughModule(
            moduleId,
            item.walkthrough,
            now,
            item.refs,
            item.origin,
            item.topicId,
            undefined,
            item.companion ? { companion: item.companion } : undefined,
          )
        : createReferenceModule(moduleId, { title: item.name, sections: item.sections }, now, item.refs, item.origin, item.topicId)
  const mod: WorkspaceModule = {
    ...base,
    title: item.name,
    savedId,
    ...(item.chat?.length ? { chat: item.chat } : {}),
    ...(item.library ? { library: true } : {}),
    ...(item.sourceIds?.length ? { sourceIds: item.sourceIds } : {}),
  }
  return { data: addModule(data, mod), moduleId }
}
