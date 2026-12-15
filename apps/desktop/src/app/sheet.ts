import type { BankEntry, BankKind, Subject } from '../contracts'
import { activeSitting, sittingAllows } from '../learning'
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
// deliberately rough guide, shown as "roughly" rather than a measured page: paper, writing
// size and margins vary, and a false claim of fitting would be worse than a loose one.
// A card or a table row is budgeted separately because neither is one line of prose.
export const sheetBudget = {
  // Glyphs on a handwritten line, after LaTeX is stripped to what it stands for.
  charactersPerLine: 45,
  linesPerSide: 42,
  tableRowLines: 2,
  // The breathing room between two entries, in lines.
  entryGap: 0.5,
  cardLines: { '3x5': 12, '4x6': 18 },
} as const

export type SheetCard = keyof typeof sheetBudget.cardLines
export type SheetSides = 1 | 2 | 'unknown'
export type SheetRule = {
  // 'unknown' is a rule we could not read. The panel then assumes one side and says so.
  sides: SheetSides
  handwritten: boolean
  // False when the class banned sheets outright, in which case nothing can be built.
  allowed: boolean
  card?: SheetCard
  // The class's own words, shown verbatim. Absent when the class set no rule.
  text?: string
}

// A sheet can be banned in the class's own words. These are the phrasings a learner quoted
// from a syllabus, not an exhaustive parser: anything else that names no room is 'unknown'.
const sheetBans = [
  /\bno\s+(?:exam\s+)?sheets?\b/i,
  /\bno\s+notes\b/i,
  /\bnone\s+(?:is\s+|are\s+)?allowed\b/i,
  /\bnot\s+(?:be\s+)?permitted\b/i,
  /\bnot\s+allowed\b/i,
  /\bclosed[\s-]book\b/i,
]

// Read the class's sheet rule loosely, in the learner's own words. "One side, handwritten"
// is the common case; "both sides", "two pages" or "double-sided" doubles the room, a card
// is its own small budget, a ban means no sheet at all, and anything else that names no
// room is reported as a rule we could not read rather than guessed at.
export function sheetRule(subject: Subject): SheetRule {
  const text = subject.contract?.exam?.sheet?.trim()
  if (!text) return { sides: 1, handwritten: false, allowed: true }
  const handwritten = /hand[\s-]?written/i.test(text)
  const allowed = !sheetBans.some((pattern) => pattern.test(text))
  const card: SheetCard | undefined = /\b3\s*[x×]\s*5\b/i.test(text)
    ? '3x5'
    : /\b4\s*[x×]\s*6\b/i.test(text)
      ? '4x6'
      : /\bindex\s+card\b/i.test(text)
        ? '3x5'
        : undefined
  const twoSides =
    /\b(two|both|double)[\s-]*(sides?|sided|pages?)\b/i.test(text) ||
    /\b(two|both)\b(?:\s+[a-z][a-z-]*)?\s+(sides?|pages?)\b/i.test(text) ||
    /\b2[\s-]*(sides?|pages?)\b/i.test(text)
  const oneSide =
    /\b(one|single)[\s-]*(side|sided|page)\b/i.test(text) ||
    /\b(one|single)\b(?:\s+[a-z][a-z-]*)?\s+(side|sided|page)\b/i.test(text) ||
    /\b1[\s-]*(side|page)\b/i.test(text)
  const sides: SheetSides = card || twoSides ? (twoSides ? 2 : 1) : oneSide ? 1 : 'unknown'
  return { sides, handwritten, allowed, ...(card ? { card } : {}), text }
}

// A topic filter is loose on purpose: "/sheet phase" should find "Phase portraits".
export function matchesSheetTopic(entry: BankEntry, topic: string): boolean {
  const wanted = topic.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!wanted) return true
  const stored = (entry.topic ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  return !!stored && (stored === wanted || stored.includes(wanted) || wanted.includes(stored))
}

// LaTeX is commands, not glyphs. Strip them to the letters a learner actually writes, so a
// label read aloud or counted against a line is the readable title, not "\mu(x) = e^...".
const silentTex = new Set([
  'left',
  'right',
  'big',
  'Big',
  'bigg',
  'Bigg',
  'bigl',
  'bigr',
  'Bigl',
  'Bigr',
  'biggl',
  'biggr',
  'displaystyle',
  'textstyle',
  'limits',
  'nolimits',
  'quad',
  'qquad',
  'frac',
  'dfrac',
  'tfrac',
  'sqrt',
  'mathrm',
  'mathnormal',
  'text',
  'operatorname',
  'mathbf',
  'mathit',
  'mathbb',
  'mathcal',
])

export function plainText(source: string): string {
  return source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\\begin\s*\{[^{}]*\}|\\end\s*\{[^{}]*\}/g, ' ')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\([a-zA-Z]+)\*?/g, (_, name: string) => (silentTex.has(name) ? ' ' : name + ' '))
    .replace(/[`*]/g, '')
    .replace(/[{}^_$&|\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export type SheetKindGroup = { kind: BankKind; entries: BankEntry[] }
export type SheetTopicGroup = { topic: string; kinds: SheetKindGroup[]; entries: BankEntry[] }
export type SheetBand = 'empty' | 'quarter' | 'half' | 'three quarters' | 'full' | 'over'
export type SheetFill = {
  lines: number
  budgetLines: number
  sides: SheetSides
  card?: SheetCard
  // lines / budgetLines, kept so a caller can draw a meter without recomputing.
  ratio: number
  // Whole lines past the budget. Zero unless the sheet is over.
  overBy: number
  band: SheetBand
  // The sentence a learner reads: the coarse band, then the honest caveat.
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

// The guide follows every band, so a rough number never reads as a measured page.
export const sheetGuide = 'A rough guide: paper and handwriting vary.'

function budgetOf(rule: SheetRule): number {
  if (rule.card) return sheetBudget.cardLines[rule.card]
  // An unread rule is budgeted as one side, which is the stricter reading.
  return sheetBudget.linesPerSide * (rule.sides === 2 ? 2 : 1)
}

// Rows of a table body: its non-empty lines, minus the |---|---| separator a markdown table
// carries between the header and its rows.
function tableRows(body: string): number {
  return body.split('\n').filter((line) => {
    const row = line.trim()
    return !!row && !/^\|?[\s:|-]+\|?$/.test(row)
  }).length
}

// One entry costs a line for its title, then its written lines: the app prints the title
// above the fact, so both take room. A rule or definition carries its "applies when" under
// it on the sheet, and a table row is taller than a line of prose.
function entryLines(entry: BankEntry): number {
  const when = entry.kind === 'rule' || entry.kind === 'definition' ? (entry.appliesWhen ?? '') : ''
  const rendered = plainText(entry.title + ' ' + entry.body + ' ' + when).length
  const base = 1 + Math.ceil(rendered / sheetBudget.charactersPerLine)
  return entry.kind === 'table' ? base + sheetBudget.tableRowLines * tableRows(entry.body) : base
}

function sideWords(rule: SheetRule): string {
  if (rule.card) return rule.card === '3x5' ? 'a 3x5 card' : 'a 4x6 card'
  return rule.sides === 2 ? 'two sides' : 'one side'
}

// A coarse band, not a percentage: the estimate is a guide, and a number to the nearest 5%
// would claim a precision the paper does not have.
function bandOf(lines: number, budgetLines: number): SheetBand {
  if (lines > budgetLines) return 'over'
  if (!lines) return 'empty'
  const ratio = lines / budgetLines
  return ratio < 0.375 ? 'quarter' : ratio < 0.625 ? 'half' : ratio < 0.875 ? 'three quarters' : 'full'
}

function estimate(groups: SheetTopicGroup[], rule: SheetRule): SheetFill {
  const entries = groups.flatMap((group) => group.entries)
  const budgetLines = budgetOf(rule)
  const gaps = Math.max(0, entries.length - 1) * sheetBudget.entryGap
  // A heading is a line of ink too: one per topic, one per kind inside it.
  const headings = groups.length + groups.reduce((sum, group) => sum + group.kinds.length, 0)
  const lines = entries.reduce((sum, entry) => sum + entryLines(entry), 0) + headings + gaps
  const ratio = budgetLines ? lines / budgetLines : 0
  const overBy = Math.max(0, Math.round(lines - budgetLines))
  const band = bandOf(lines, budgetLines)
  const side = sideWords(rule)
  const words =
    band === 'empty'
      ? 'Nothing on the sheet yet'
      : band === 'over'
        ? `Over by roughly ${overBy} ${overBy === 1 ? 'line' : 'lines'}. ${sheetGuide}`
        : band === 'full'
          ? `About full. ${sheetGuide}`
          : `Roughly ${band === 'half' ? 'half' : band === 'three quarters' ? 'three quarters' : 'a quarter'} of ${side}. ${sheetGuide}`
  return {
    lines,
    budgetLines,
    sides: rule.sides,
    ...(rule.card ? { card: rule.card } : {}),
    ratio,
    overBy,
    band,
    words,
  }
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
// order when they chose one, with a fill estimate against the class's rule. A topic narrows
// what is shown; the learner's saved picks always keep the rest of the sheet.
export function buildSheet(subject: Subject, options: { topic?: string; picked?: readonly string[] } = {}): Sheet {
  const rule = sheetRule(subject)
  // During an active sitting the only readable bank is the parity sheet. Restrict the
  // loaded sheet to the learner's saved entries even if a caller omits picks.
  const allowed = activeSitting(subject) ? new Set(subject.sheet?.entryIds ?? []) : undefined
  const picked = allowed
    ? (options.picked ?? [...allowed]).filter((entryId) => allowed.has(entryId))
    : options.picked
  const wanted = wantedEntries(subject, options.topic, picked)
  const groups = group(wanted.entries)
  const entries = groups.flatMap((group) => group.entries)
  const fill = estimate(groups, rule)
  return { groups, entries, fill, over: fill.band === 'over', rule, dropped: wanted.dropped }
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
// the sheet that was there before, and refuses when a later save moved it on. A save that
// would write the same picks again returns no change, so the caller can say "Nothing changed."
export function saveSheet(data: Subject, entryIds: readonly string[], clock: Clock): SheetResult {
  const permission = sittingAllows(data, 'sheet')
  if (!permission.allowed) return { data, reason: permission.refusal }
  const picked: string[] = []
  const seen = new Set<string>()
  for (const id of entryIds) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    picked.push(id)
  }
  if (picked.length > maxSheetEntries) {
    return { data, reason: `A sheet holds up to ${maxSheetEntries} entries.` }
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
