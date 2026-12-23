import type { BankEntry, PackId, Subject } from '../contracts'
import { sittingAllows, type SittingContext } from '../learning'
import { interviewEnabled } from './interview'
import { searchBank, usableBankEntries } from './bank'
import { kindLabel, savedItems } from './saved'
import { ensureWorkspace } from './workspace'

// One list backs the ⌘K panel, the shortcut sheet and slash commands in the message box.
// `uses` says what running it costs: `local` never contacts the teacher or records evidence,
// `teacher` sends the same request as the matching button, and `compose` only edits the draft.
export type CommandUse = 'local' | 'teacher' | 'compose'
export type CommandId =
  | 'open'
  | 'find'
  | 'commands'
  | 'save'
  | 'rename'
  | 'notebook'
  | 'clips'
  | 'settings'
  | 'sheet'
  | 'interview'
  | 'errors'
  | 'watch'
  | 'review'
  | 'mix'
  | 'exam'
  | 'export'
  | 'sit'
  | 'blind'
  | 'today'
  | 'close'
  | 'back'
  | 'next'
  | 'similar'
  | 'topic'
  | 'visual-check'
export type Command = {
  id: CommandId
  slash: string
  title: string
  keys?: string
  uses: CommandUse
  arg?: string
  // A pack command disappears from a subject whose packs exclude it. An absent pack
  // list is the legacy subject, which keeps every tool.
  pack?: PackId
}

const baseCommands: readonly Command[] = [
  { id: 'open', slash: 'open', title: 'Open a file or saved item', keys: '⌘O', uses: 'local', arg: 'name' },
  { id: 'find', slash: 'f', title: 'Find in your bank', uses: 'local', arg: 'query' },
  { id: 'save', slash: 'save', title: 'Save the focused card', keys: '⌘S', uses: 'local', arg: 'name' },
  { id: 'rename', slash: 'rename', title: 'Rename the focused saved card', uses: 'local', arg: 'new name' },
  { id: 'notebook', slash: 'library', title: 'Open the Library', uses: 'local' },
  { id: 'clips', slash: 'notes', title: 'Open your notes', uses: 'local' },
  { id: 'settings', slash: 'settings', title: 'Subject settings and packs', keys: '⌘,', uses: 'local' },
  { id: 'interview', slash: 'interview', title: 'Practice an interview', uses: 'local', arg: 'what for', pack: 'interview' },
  { id: 'sheet', slash: 'sheet', title: 'Build the exam sheet', uses: 'local', arg: 'topic', pack: 'math-stats' },
  { id: 'errors', slash: 'errors', title: 'See your mistake ledger', uses: 'local' },
  { id: 'watch', slash: 'watch', title: 'Jump to Watch for', uses: 'local' },
  { id: 'review', slash: 'review', title: 'Start today’s review', uses: 'local' },
  { id: 'mix', slash: 'mix', title: 'Build a mixed practice set', uses: 'local', arg: 'n' },
  { id: 'exam', slash: 'exam', title: 'Practise a past or practice exam', uses: 'local' },
  { id: 'export', slash: 'export', title: 'Export this subject as Markdown', uses: 'local' },
  { id: 'sit', slash: 'sit', title: 'Start a sitting', uses: 'local', arg: 'name' },
  { id: 'blind', slash: 'blind', title: 'Blind review flagged items', uses: 'local' },
  { id: 'today', slash: 'today', title: 'Today: your next step', uses: 'local' },
  { id: 'close', slash: 'close', title: 'Close the focused card', uses: 'local' },
  { id: 'back', slash: 'back', title: 'Return to my work', uses: 'local' },
  { id: 'next', slash: 'next', title: 'Next beat', uses: 'teacher' },
  { id: 'similar', slash: 'similar', title: 'Practice another like this', uses: 'teacher' },
  { id: 'topic', slash: 'topic', title: 'Change topic', uses: 'compose' },
  { id: 'commands', slash: 'help', title: 'Show all commands and shortcuts', keys: '⌘K', uses: 'local' },
]

// Developer-only command: absent from production builds along with the whole visual check tool.
const devCommands: Command[] = []
if (import.meta.env.DEV) {
  devCommands.push({ id: 'visual-check', slash: 'visual-check', title: 'Refresh the visual check subject', uses: 'local' })
}
export const commands: readonly Command[] = [...baseCommands, ...devCommands]

// The commands a list lets a subject see: core always, a pack's only when that pack is on.
// One gate serves the palette, the composer and the room's refusal, so a command can never
// be listed in one place and refused in another.
export function availableCommands(list: readonly Command[], data: Subject): Command[] {
  const packs = data.packs
  return list.filter((command) => command.pack === 'interview'
    ? interviewEnabled(data)
    : !command.pack || packs === undefined || packs.includes(command.pack))
}

export function commandsFor(data: Subject): Command[] {
  return availableCommands(commands, data)
}

export type Slash =
  | { kind: 'none' }
  | { kind: 'escaped'; text: string }
  | { kind: 'partial'; name: string }
  | { kind: 'unknown'; name: string }
  | { kind: 'command'; command: Command; arg: string }

// A message that starts with / is a command and never goes to the teacher.
// Start with // to send a message that begins with a slash.
export function parseSlash(text: string): Slash {
  if (!text.startsWith('/')) return { kind: 'none' }
  if (text.startsWith('//')) return { kind: 'escaped', text: text.slice(1) }
  const match = /^\/([a-zA-Z-]*)(\s+([\s\S]*))?$/.exec(text)
  if (!match) return { kind: 'unknown', name: text.slice(1).split(/\s/)[0]! }
  const name = match[1]!.toLowerCase()
  const command = commands.find((c) => c.slash === name)
  if (match[2] === undefined) {
    if (command) return { kind: 'command', command, arg: '' }
    return commands.some((c) => c.slash.startsWith(name)) ? { kind: 'partial', name } : { kind: 'unknown', name }
  }
  return command ? { kind: 'command', command, arg: match[3]!.trim() } : { kind: 'unknown', name }
}

// A slash prefix comes first, then a word from a title. Typing /today must not be beaten to
// Enter by "Start today's review" because its title happens to contain the word "today".
export function matchCommands(name: string, available: readonly Command[] = commands) {
  const q = name.toLowerCase()
  const prefix = available.filter((c) => c.slash.startsWith(q))
  const titled = available.filter(
    (c) => !c.slash.startsWith(q) && q.length > 1 && c.title.toLowerCase().includes(q),
  )
  return [...prefix, ...titled]
}

// The three shapes of the ⌘K panel: every command, quick open, and the bank lookup
// that opens when focus is in an answer field.
export type PaletteScope = 'all' | 'open' | 'bank'

// Only a confirmed entry may be read, and the bank's own ranking decides the order.
// Empty query lists the bank as it is kept.
export type BankLookupResult = { entries: BankEntry[]; reason?: string }

export function bankLookupItems(
  entries: readonly BankEntry[],
  query: string,
  subject: SittingContext,
): BankLookupResult {
  const usable = usableBankEntries([...entries])
  const allowed = usable.filter((entry) => sittingAllows(subject, 'lookup', { entryId: entry.id }).allowed)
  const matches = searchBank(allowed, query, { subject }).map((match) => match.entry)
  if (matches.length) return { entries: matches }
  const permission = sittingAllows(subject, 'lookup')
  return { entries: [], ...(permission.allowed ? {} : { reason: permission.refusal }) }
}

export function bankEntryDetail(entry: BankEntry): string {
  const kind = entry.kind.charAt(0).toUpperCase() + entry.kind.slice(1)
  return [kind, entry.source.label].filter(Boolean).join(' · ')
}

// Reading a bank entry during an attempt is help (ADR 8). The exam's reference-parity
// sheet (TP11) is the one planned exception: when a sheet can name its entries, they
// arrive here as exempt ids, so this stays the single place that decides. The list
// assumes the parity sheet names bank entry ids: the sheet stores those ids alongside
// its sections, rather than repeating titles this would have to match.
export function lookupCountsAsHelp(entry: BankEntry, examSheetEntryIds: readonly string[] = []): boolean {
  return !examSheetEntryIds.includes(entry.id)
}

export type QuickItem = {
  key: string
  kind: 'upload' | 'saved' | 'desk' | 'bank'
  label: string
  detail: string
  sourceId?: string
  savedId?: string
  moduleId?: string
  entryId?: string
}

// What quick open can reach in the current subject: cards on the desk (including the tray),
// saved items, bank entries and uploads. Closed cards stay in History. Each thing appears once.
// Bank entries obey the same lookup gate as the Bank module: during a sitting only entries on
// the saved exam sheet remain reachable.
export function quickItems(data: Subject, scope: 'open' | 'mention' = 'open'): QuickItem[] {
  const modules = data.workspace ? ensureWorkspace(data).modules : []
  const topics = new Map((data.journey?.steps ?? []).map((s) => [s.id, s.topic] as const))
  const savedFrom = new Set(savedItems(data).map((i) => i.from))
  const desk: QuickItem[] = modules
    .filter((m) => m.open && !m.minimized && m.kind !== 'document' && !m.savedId && !savedFrom.has(m.id))
    .reverse()
    .map((m) => ({ key: 'm:' + m.id, kind: 'desk', label: m.title, detail: kindLabel(m) + ' · On desk', moduleId: m.id }))
  const saved: QuickItem[] = savedItems(data)
    .slice()
    .reverse()
    .map((i) => {
      // A saved card that is still on the desk (the original or a reopened copy) is focused, not copied again.
      const copy = modules.find((m) => m.open && !m.minimized && (m.savedId === i.id || m.id === i.from))
      const topic = i.topicId && topics.get(i.topicId)
      const kind = kindLabel({ kind: i.kind, ...(i.kind === 'activity' ? { tool: i.tool } : {}) })
      return {
        key: 's:' + i.id,
        kind: 'saved',
        label: i.name,
        detail: ['Saved ' + kind, topic, copy && 'On desk'].filter(Boolean).join(' · '),
        savedId: i.id,
        ...(copy ? { moduleId: copy.id } : {}),
      }
    })
  const bank: QuickItem[] = scope === 'mention' ? [] : (data.bank ?? [])
    .filter((entry) => sittingAllows(data, 'lookup', { entryId: entry.id }).allowed)
    .map((entry) => ({
      key: 'b:' + entry.id,
      kind: 'bank',
      label: entry.title,
      detail: ['Bank', bankEntryDetail(entry), entry.status !== 'confirmed' ? 'Suggested' : '']
        .filter(Boolean)
        .join(' · '),
      entryId: entry.id,
    }))
  const uploads: QuickItem[] = data.sources.map((s) => {
    const card = modules.find((m) => m.kind === 'document' && m.sourceId === s.id && m.open && !m.minimized)
    return {
      key: 'u:' + s.id,
      kind: 'upload',
      label: s.name,
      detail: ['Upload', card && (card.kind === 'document' ? 'page ' + card.page + ' · On desk' : 'On desk')]
        .filter(Boolean)
        .join(' · '),
      sourceId: s.id,
    }
  })
  return [...desk, ...saved, ...bank, ...uploads]
}

function subsequence(word: string, text: string) {
  let at = 0
  for (const ch of word) {
    at = text.indexOf(ch, at) + 1
    if (!at) return false
  }
  return true
}

function score(item: QuickItem, words: string[], whole: string) {
  const label = item.label.toLowerCase()
  const starts = label.split(/[\s·_\-()]+/)
  const detail = item.detail.toLowerCase()
  let total = label.startsWith(whole) ? 5 : 0
  for (const word of words) {
    if (starts.some((s) => s.startsWith(word))) total += 3
    else if (label.includes(word)) total += 2
    else if (detail.includes(word)) total += 1
    else if (word.length > 1 && subsequence(word, label)) total += 0.5
    else return 0
  }
  return total
}

export function searchQuick(items: QuickItem[], query: string): QuickItem[] {
  const whole = query.trim().toLowerCase()
  if (!whole) return items
  const words = whole.split(/\s+/)
  return items
    .map((item, index) => ({ item, index, s: score(item, words, whole) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .map((r) => r.item)
}

// "midterm p.7", "midterm page 7" and "midterm :7" always name a page. A bare trailing number
// ("midterm 42") is a page only when it is not part of a name that matches ("week 3").
export function searchWithPage(items: QuickItem[], query: string): { results: QuickItem[]; page?: number } {
  const explicit = /^(.*?)\s*(?:\bp\.?\s*|\bpage\s+|:)(\d{1,4})$/i.exec(query.trim())
  if (explicit && explicit[1]!.trim()) {
    const results = searchQuick(items, explicit[1]!)
    return { results, page: Number(explicit[2]) }
  }
  const results = searchQuick(items, query)
  const bare = /^(.*\S)\s+(\d{1,4})$/.exec(query.trim())
  if (results.length || !bare) return { results }
  const retry = searchQuick(items, bare[1]!)
  return retry[0]?.kind === 'upload' ? { results: retry, page: Number(bare[2]) } : { results }
}

// An @mention is plain visible text. It counts only while "@Name" is still in the message,
// so deleting the text removes the mention. At most three are honoured.
export function findMentions(text: string, items: QuickItem[]): QuickItem[] {
  return items
    .map((item) => ({ item, at: text.indexOf('@' + item.label) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at)
    .slice(0, 3)
    .map((m) => m.item)
}
