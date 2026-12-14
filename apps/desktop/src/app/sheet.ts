import type { BankEntry, BankKind, Subject } from '../contracts'
import { usableBankEntries } from './bank'
import type { SavedChange, SheetRefusal } from './change'
import type { Clock } from './memory'

// The exam sheet is built from the bank the learner has confirmed. It is not a place to
// keep ideas the learner has not checked: an unconfirmed entry would put an untrusted
// fact under exam pressure, so only `usableBankEntries` can reach it.
//
// This module also owns the "parity sheet" seam. `onSheet` answers whether an entry is
// on the learner's sheet, so a later slice can exempt those entries from "with reference"
// without changing how picks are stored or ordered.

// A sheet holds at most 120 entries. A one-page sheet rarely needs more, and a cap keeps
// the stored field small without another settings surface.
export const maxSheetEntries = 120

// A line of handwriting and how many fit on one side of a page. The numbers are a
// deliberately rough guide, shown as "about" rather than a measured page: paper, writing
// size and margins vary, and a false claim of fitting would be worse than a loose one.
export const sheetBudget = { charactersPerLine: 52, linesPerSide: 42 } as const

export type SheetRule = {
  sides: 1 | 2
  handwritten: boolean
  // The class's own words, shown verbatim. Absent when the class set no rule.
  text?: string
}

// Read the class's sheet rule loosely, in the learner's own words. "One side, handwritten"
// is the common case; "both sides" or "two-sided" doubles the room, and anything we cannot
// read is treated as the stricter one side.
export function sheetRule(subject: Subject): SheetRule {
  const text = subject.contract?.exam?.sheet?.trim()
  if (!text) return { sides: 1, handwritten: false }
  const twoSides = /\b(two|both|double)[\s-]*(sides?|sided)\b/i.test(text) || /\b2[\s-]*sides?\b/i.test(text)
  return {
    sides: twoSides ? 2 : 1,
    handwritten: /hand[\s-]?written/i.test(text),
    text,
  }
}

// A topic filter is loose on purpose: "/sheet phase" should find "Phase portraits".
export function matchesSheetTopic(entry: BankEntry, topic: string): boolean {
  const wanted = topic.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!wanted) return true
  const stored = (entry.topic ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  return !!stored && (stored === wanted || stored.includes(wanted) || wanted.includes(stored))
}

export type SheetKindGroup = { kind: BankKind; entries: BankEntry[] }
export type SheetTopicGroup = { topic: string; kinds: SheetKindGroup[]; entries: BankEntry[] }
export type SheetFill = {
  characters: number
  lines: number
  budgetLines: number
  sides: 1 | 2
  // lines / budgetLines, kept so a caller can draw a meter without recomputing.
  ratio: number
  // The sentence a learner reads, such as "About 80% of one side".
  words: string
}
export type Sheet = {
  groups: SheetTopicGroup[]
  // The same entries in the order they appear on the sheet.
  entries: BankEntry[]
  fill: SheetFill
  over: boolean
  rule: SheetRule
  // Picked ids that are no longer confirmed or no longer in the bank. They are not on the
  // sheet, and the panel says so rather than dropping the learner's work silently.
  dropped: string[]
}

function linesOf(text: string): number {
  if (!text) return 0
  return text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / sheetBudget.charactersPerLine)), 0)
}

function estimate(entries: BankEntry[], rule: SheetRule): SheetFill {
  const characters = entries.reduce((sum, entry) => sum + entry.title.length + entry.body.length, 0)
  // The title sits on its own line above the fact, so each entry pays for both.
  const lines = entries.reduce((sum, entry) => sum + linesOf(entry.title) + linesOf(entry.body), 0)
  const budgetLines = sheetBudget.linesPerSide * rule.sides
  const ratio = budgetLines ? lines / budgetLines : 0
  const side = rule.sides === 1 ? 'one side' : 'two sides'
  const over = lines > budgetLines
  const words = over
    ? `Over ${side} by about ${lines - budgetLines} ${lines - budgetLines === 1 ? 'line' : 'lines'}: drop something`
    : !entries.length
      ? 'Nothing on the sheet yet'
      : ratio < 0.05
        ? `A few lines of ${side}`
        : `About ${Math.max(5, Math.round((ratio * 100) / 5) * 5)}% of ${side}`
  return { characters, lines, budgetLines, sides: rule.sides, ratio, words }
}

function topicOf(entry: BankEntry): string {
  return entry.topic?.trim() || 'No topic'
}

function group(entries: BankEntry[]): SheetTopicGroup[] {
  const groups = new Map<string, BankEntry[]>()
  for (const entry of entries) {
    const topic = topicOf(entry)
    const list = groups.get(topic)
    if (list) list.push(entry)
    else groups.set(topic, [entry])
  }
  return [...groups].map(([topic, list]) => {
    // Kind sections follow the learner's picked order, so moving an entry up can bring its
    // kind section with it. A topic or kind appears where its first entry does.
    const kinds: SheetKindGroup[] = []
    for (const entry of list) {
      const kind = kinds.find((group) => group.kind === entry.kind)
      if (kind) kind.entries.push(entry)
      else kinds.push({ kind: entry.kind, entries: [entry] })
    }
    return { topic, kinds, entries: kinds.flatMap((group) => group.entries) }
  })
}

// What a learner asked for: a topic or the whole subject, and optionally their own picked
// order. Picked ids that are gone or unconfirmed are reported, never shown.
function wantedEntries(subject: Subject, topic: string | undefined, picked: readonly string[] | undefined): {
  entries: BankEntry[]
  dropped: string[]
} {
  const bank = subject.bank ?? []
  if (picked === undefined) {
    return { entries: usableBankEntries(bank).filter((entry) => !topic || matchesSheetTopic(entry, topic)), dropped: [] }
  }
  const byId = new Map(bank.map((entry) => [entry.id, entry]))
  const seen = new Set<string>()
  const entries: BankEntry[] = []
  const dropped: string[] = []
  for (const id of picked) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    const entry = byId.get(id)
    if (!entry || entry.status !== 'confirmed') {
      dropped.push(id)
      continue
    }
    if (topic && !matchesSheetTopic(entry, topic)) continue
    entries.push(entry)
  }
  return { entries, dropped }
}

// The one-page sheet: confirmed entries grouped by topic then kind, in the learner's picked
// order when they chose one, with a fill estimate against the class's rule.
export function buildSheet(subject: Subject, options: { topic?: string; picked?: readonly string[] } = {}): Sheet {
  const rule = sheetRule(subject)
  const wanted = wantedEntries(subject, options.topic, options.picked)
  const groups = group(wanted.entries)
  const entries = groups.flatMap((group) => group.entries)
  const fill = estimate(entries, rule)
  return { groups, entries, fill, over: fill.lines > fill.budgetLines, rule, dropped: wanted.dropped }
}

// The parity-sheet seam: is this entry on the learner's saved sheet? A later slice can use
// this to exempt sheet entries from "with reference" without reading the pick order.
export function onSheet(subject: Subject, entryId: string): boolean {
  return (subject.sheet?.entryIds ?? []).includes(entryId)
}

export type SheetResult = { data: Subject; saved?: SavedChange; reason?: string }

const changedRefusal: SheetRefusal = 'Your sheet changed since, so this can no longer be undone.'

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

// Save the learner's pick and its order. An empty pick removes the sheet rather than keeping
// an empty record, the same way an empty bank leaves its field unset. Undo puts back exactly
// the sheet that was there before, and refuses when a later save moved it on.
export function saveSheet(data: Subject, entryIds: readonly string[], clock: Clock): SheetResult {
  const picked: string[] = []
  const seen = new Set<string>()
  for (const id of entryIds) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    picked.push(id)
  }
  if (picked.length > maxSheetEntries) {
    return { data, reason: `A sheet holds ${maxSheetEntries} entries at most. Remove one before adding another.` }
  }
  const before = data.sheet
  const after = picked.length ? { entryIds: picked, updatedAt: clock.now } : undefined
  if ((!before && !after) || (before && after && sameIds(before.entryIds, after.entryIds))) return { data }
  const refusal = (live: Subject): SheetRefusal | undefined => {
    const current = live.sheet
    if (!current) return after ? changedRefusal : undefined
    return after && sameIds(current.entryIds, after.entryIds) ? undefined : changedRefusal
  }
  return {
    data: { ...data, sheet: after },
    saved: {
      kind: 'sheet',
      label: after ? (before ? 'Sheet changed' : 'Sheet saved') : 'Sheet cleared',
      refusal,
      undo: (live) => {
        if (refusal(live)) return live
        return { ...live, sheet: before }
      },
    },
  }
}
