import { chatLimit, type ChatMessage, type Subject, type WorkspaceModule } from '../contracts'
import { sittingAllows } from '../learning'
import { ensureWorkspace, withWorkspace } from './workspace'
import { savedFor } from './saved'

// A module's own chat: quick questions about what is in front of the learner. The learner's
// message is exactly what they typed. What they pointed at rides along as `about`, and the
// module's content is sent separately as context, never written into their message.

/** Turns an "Ask" prefix such as `About term $c$ (Damping): ` into a short label. */
export function chatAbout(prefix: string): string | undefined {
  const label = prefix
    .trim()
    .replace(/:$/, '')
    .replace(/^About\s+/i, '')
    .replace(/[“”"]/g, '')
    .trim()
  return label ? label.slice(0, 200) : undefined
}

/** Appends a message, keeping the newest `chatLimit`, and mirrors the chat onto the module's saved item. */
export function addChatMessage(
  data: Subject,
  moduleId: string,
  message: ChatMessage,
): { data: Subject; reason?: string } {
  const permission = sittingAllows(data, 'chat')
  if (!permission.allowed) return { data, reason: permission.refusal }
  const mod = ensureWorkspace(data).modules.find((m) => m.id === moduleId)
  if (!mod) return { data }
  const chat = [...(mod.chat ?? []), message].slice(-chatLimit)
  let next = withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => (m.id === moduleId ? { ...m, chat } : m)),
  }))
  const saved = savedFor(next, { ...mod, chat })
  if (saved) next = { ...next, saved: (next.saved ?? []).map((i) => (i.id === saved.id ? { ...i, chat } : i)) }
  return { data: next }
}

/** What the chat model sees besides the question: the module, the pointed part and recent messages. */
export function chatFocus(moduleFocus: object, mod: WorkspaceModule, about?: string): string {
  const history = (mod.chat ?? []).slice(-10).map((m) => ({ from: m.from, text: m.text.slice(0, 1500) }))
  const build = (h: typeof history) => JSON.stringify({ ...moduleFocus, chat: h, ...(about ? { about } : {}) })
  let focus = build(history)
  // The host accepts up to 12,000 characters of context; drop the oldest messages first.
  while (focus.length > 12000 && history.length) focus = build(history.splice(0, 1) && history)
  return focus.length > 12000 ? JSON.stringify({ moduleId: mod.id, moduleKind: mod.kind, title: mod.title, chat: [], ...(about ? { about } : {}) }) : focus
}

/** Show anyway: the learner chose to see a held-back answer in the chat. Mirrors onto the saved item. */
export function revealChatSpoiler(
  data: Subject,
  moduleId: string,
  index: number,
): { data: Subject; reason?: string } {
  const permission = sittingAllows(data, 'reveal')
  if (!permission.allowed) return { data, reason: permission.refusal }
  const mod = ensureWorkspace(data).modules.find((m) => m.id === moduleId)
  if (!mod?.chat?.[index]?.spoiler) return { data }
  const chat = mod.chat.map((c, i) =>
    i === index ? { from: c.from, text: c.spoiler!, ...(c.about ? { about: c.about } : {}), at: c.at } : c,
  )
  let next = withWorkspace(data, (ws) => ({
    ...ws,
    modules: ws.modules.map((m) => (m.id === moduleId ? { ...m, chat } : m)),
  }))
  const saved = savedFor(next, { ...mod, chat })
  if (saved) next = { ...next, saved: (next.saved ?? []).map((i) => (i.id === saved.id ? { ...i, chat } : i)) }
  return { data: next }
}
