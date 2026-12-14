import type { BankEntry, BankKind, BankSource, BankSymbol, PackId, Subject } from '../contracts'
import { bankEntry as bankEntrySchema } from '../contracts'
import { parseMath } from '../teaching-tools'
import type { Clock } from './memory'

// The bank's own cap, separate from the 150 saved items (ADR 12, conflict 6).
export const maxBankEntries = 2000

// A change the learner can undo from History, in the same shape app/memory.ts uses.
export type BankChange = {
  kind: 'bank'
  label: string
  undo?: (data: Subject) => Subject
}

// What a teacher turn, an import or the learner proposes. It has no id, status or
// timestamps yet: those are the app's to assign, never the model's.
export type BankCandidate = {
  kind: BankKind
  title: string
  body: string
  symbols?: BankSymbol[]
  appliesWhen?: string
  mistake?: string
  topic?: string
  source: BankSource
  by: 'teacher' | 'learner'
  pack?: PackId
}

export type BankProposal = {
  data: Subject
  saved?: BankChange
  added: number
  skipped: number
  reason?: string
}
export type BankResult = { data: Subject; saved?: BankChange; reason?: string }
export type BankEdit = {
  kind?: BankKind
  title?: string
  body?: string
  // null clears the field; undefined leaves it alone.
  symbols?: BankSymbol[] | null
  appliesWhen?: string | null
  mistake?: string | null
  topic?: string | null
}

// Entries a checker, hint or answer key may read. An unverified entry is untrusted:
// the model wrote it, or it was pulled from a page, and nobody has checked it yet.
export function usableBankEntries(entries: BankEntry[]): BankEntry[] {
  return entries.filter((entry) => entry.status === 'confirmed')
}

// Normalise both the query and the stored text the same way, so "MS_E", "mse" and
// "M S E" meet, and LaTeX ("\mu(x)") meets the typed symbol ("μ(x)").
const greek: Record<string, string> = {
  α: 'alpha',
  β: 'beta',
  γ: 'gamma',
  δ: 'delta',
  ε: 'epsilon',
  ζ: 'zeta',
  η: 'eta',
  θ: 'theta',
  ι: 'iota',
  κ: 'kappa',
  λ: 'lambda',
  μ: 'mu',
  ν: 'nu',
  ξ: 'xi',
  ο: 'omicron',
  π: 'pi',
  ρ: 'rho',
  σ: 'sigma',
  τ: 'tau',
  υ: 'upsilon',
  φ: 'phi',
  χ: 'chi',
  ψ: 'psi',
  ω: 'omega',
}

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[α-ω]/g, (letter) => ` ${greek[letter] ?? letter} `)
    .replace(/\\[a-zA-Z]+/g, (command) => ` ${command.slice(1)} `)
    .replace(/[_^{}$\\|~]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

type Field = { words: string[]; flat: string }

function field(text: string): Field {
  const words = normalize(text).split(' ').filter(Boolean)
  return { words, flat: words.join('') }
}

// Entry objects are replaced, never mutated, so caching by identity is safe and keeps
// a 2,000-entry search well inside its budget after the first pass.
type Index = { title: Field; body: Field; symbols: Field; context: Field }
const indexes = new WeakMap<BankEntry, Index>()

function indexOf(entry: BankEntry): Index {
  const cached = indexes.get(entry)
  if (cached) return cached
  const built: Index = {
    title: field(entry.title),
    body: field(entry.body),
    symbols: field((entry.symbols ?? []).map((symbol) => `${symbol.symbol} ${symbol.meaning}`).join(' ')),
    context: field([entry.appliesWhen, entry.topic].filter(Boolean).join(' ')),
  }
  indexes.set(entry, built)
  return built
}

function matches(target: Field, word: string): boolean {
  if (target.words.includes(word)) return true
  if (word.length < 3) return false
  return target.flat.includes(word) || target.words.some((stored) => stored.startsWith(word) || stored.includes(word))
}

function queryWords(query: string): string[] {
  const parts = query
    .trim()
    .split(/\s+/)
    .map((part) => normalize(part).replace(/ /g, ''))
    .filter(Boolean)
  // "M S E" is one name spelled out, not three one-letter words.
  if (parts.length > 1 && parts.every((part) => part.length === 1)) return [parts.join('')]
  return parts
}

export type BankMatch = { id: string; entry: BankEntry; score: number; inTitle: boolean }

// Loose word matching over title, body, symbols, appliesWhen and topic. Every word in
// the query must land somewhere. Title matches rank first, then confirmed entries.
export function searchBank(
  entries: BankEntry[],
  query: string,
  options: { unverifiedOnly?: boolean; limit?: number } = {},
): BankMatch[] {
  const pool = options.unverifiedOnly ? entries.filter((entry) => entry.status === 'unverified') : entries
  const words = queryWords(query)
  if (!words.length) {
    const all = pool.map((entry) => ({ id: entry.id, entry, score: 0, inTitle: false }))
    return options.limit ? all.slice(0, options.limit) : all
  }
  const ranked: { match: BankMatch; order: number }[] = []
  pool.forEach((entry, order) => {
    const index = indexOf(entry)
    let score = 0
    let inTitle = false
    for (const word of words) {
      if (matches(index.title, word)) {
        score += 8
        inTitle = true
      } else if (matches(index.symbols, word)) score += 5
      else if (matches(index.context, word)) score += 3
      else if (matches(index.body, word)) score += 1
      else return
    }
    ranked.push({ order, match: { id: entry.id, entry, score, inTitle } })
  })
  const confirmed = (match: BankMatch) => (match.entry.status === 'confirmed' ? 1 : 0)
  ranked.sort(
    (a, b) =>
      Number(b.match.inTitle) - Number(a.match.inTitle) ||
      confirmed(b.match) - confirmed(a.match) ||
      b.match.score - a.match.score ||
      a.order - b.order,
  )
  const results = ranked.map(({ match }) => match)
  return options.limit ? results.slice(0, options.limit) : results
}

export type BankWarning = { kind: 'syntax' | 'dimension'; message: string }

// A cheap sanity check for a formula or constant, shown later in the verify queue.
// It never blocks saving: a warning means "look at this", not "this is wrong".
//
// The local symbolic engine checks equivalence, not units, so there is no dimension
// warning yet. When a dimension engine lands it appends `kind: 'dimension'` here.
export function bankEntryWarnings(entry: BankEntry): BankWarning[] {
  if (entry.kind !== 'formula' && entry.kind !== 'constant') return []
  const body = entry.body.trim()
  if (!body) return []
  if (parseMath(body)) return []
  // An equation is checked side by side, so a LaTeX-heavy left side cannot hide a
  // malformed right side. A system of equations checks every side.
  const sides = body.split('=').map((side) => side.trim())
  if (sides.length > 1 && sides.every((side) => !side || parseMath(side))) return []
  return [
    {
      kind: 'syntax',
      message: 'This does not parse as an equation or expression. Check its brackets, signs and operators.',
    },
  ]
}

function candidateEntry(candidate: BankCandidate, clock: Clock, status: BankEntry['status']): BankEntry {
  return {
    id: clock.id(),
    kind: candidate.kind,
    title: candidate.title,
    body: candidate.body,
    ...(candidate.symbols?.length ? { symbols: candidate.symbols } : {}),
    ...(candidate.appliesWhen ? { appliesWhen: candidate.appliesWhen } : {}),
    ...(candidate.mistake ? { mistake: candidate.mistake } : {}),
    ...(candidate.topic ? { topic: candidate.topic } : {}),
    source: candidate.source,
    status,
    by: candidate.by,
    createdAt: clock.now,
    updatedAt: clock.now,
    ...(candidate.pack ? { pack: candidate.pack } : {}),
  }
}

// Undo an insertion. The field's absence is restored as undefined, never by omitting it,
// because callers merge the result.
function undoAdd(ids: string[], wasAbsent: boolean) {
  const added = new Set(ids)
  return (data: Subject): Subject => {
    const live = (data.bank ?? []).filter((entry) => !added.has(entry.id))
    if (!live.length && wasAbsent) return { ...data, bank: undefined }
    return { ...data, bank: live }
  }
}

// Undo a change to one entry, but only while that entry has not moved on since.
function undoChange(entryId: string, changedAt: number, before: BankEntry) {
  return (data: Subject): Subject => ({
    ...data,
    bank: (data.bank ?? []).map((entry) =>
      entry.id === entryId && entry.updatedAt === changedAt ? before : entry,
    ),
  })
}

// Teacher turns and equation-sheet imports arrive as candidates. They are kept
// unverified until the learner confirms them, and a near-duplicate of something already
// in the bank is skipped rather than kept twice.
export function proposeBankEntries(data: Subject, candidates: BankCandidate[], clock: Clock): BankProposal {
  const bank = data.bank ?? []
  const titles = new Set(bank.map((entry) => normalize(entry.title)))
  const bodies = new Set(bank.map((entry) => normalize(entry.body)))
  const added: BankEntry[] = []
  let skipped = 0
  let full = 0
  for (const candidate of candidates) {
    const parsed = bankEntrySchema.safeParse(candidateEntry(candidate, clock, 'unverified'))
    if (!parsed.success) {
      skipped++
      continue
    }
    const title = normalize(parsed.data.title)
    const body = normalize(parsed.data.body)
    if (titles.has(title) || bodies.has(body)) {
      skipped++
      continue
    }
    if (bank.length + added.length >= maxBankEntries) {
      full++
      continue
    }
    titles.add(title)
    bodies.add(body)
    added.push(parsed.data)
  }
  const reason = full
    ? `The bank holds at most 2,000 entries; ${full} were not added.`
    : undefined
  if (!added.length) {
    return { data, added: 0, skipped: skipped + full, ...(reason ? { reason } : {}) }
  }
  return {
    data: { ...data, bank: [...bank, ...added] },
    saved: {
      kind: 'bank',
      label: added.length === 1 ? 'Added 1 bank entry' : `Added ${added.length} bank entries`,
      undo: undoAdd(
        added.map((entry) => entry.id),
        data.bank === undefined,
      ),
    },
    added: added.length,
    skipped: skipped + full,
    ...(reason ? { reason } : {}),
  }
}

// The learner's own entry. It stays unverified unless they say they have checked it.
export function addBankEntry(
  data: Subject,
  candidate: BankCandidate,
  clock: Clock,
  confirm = false,
): BankResult {
  const bank = data.bank ?? []
  if (bank.length >= maxBankEntries) {
    return {
      data,
      reason: `The bank holds at most 2,000 entries. Remove one before adding another.`,
    }
  }
  const parsed = bankEntrySchema.safeParse(candidateEntry(candidate, clock, confirm ? 'confirmed' : 'unverified'))
  if (!parsed.success) return { data, reason: 'That entry is missing something a bank entry needs.' }
  return {
    data: { ...data, bank: [...bank, parsed.data] },
    saved: {
      kind: 'bank',
      label: 'Bank entry added',
      undo: undoAdd([parsed.data.id], data.bank === undefined),
    },
  }
}

export function confirmBankEntry(data: Subject, entryId: string, clock: Clock): BankResult {
  const bank = data.bank ?? []
  const current = bank.find((entry) => entry.id === entryId)
  if (!current) return { data, reason: 'That entry is no longer in the bank.' }
  if (current.status === 'confirmed') return { data, reason: 'That entry is already confirmed.' }
  const next: BankEntry = { ...current, status: 'confirmed', updatedAt: clock.now }
  return {
    data: { ...data, bank: bank.map((entry) => (entry.id === entryId ? next : entry)) },
    saved: {
      kind: 'bank',
      label: 'Bank entry confirmed',
      undo: undoChange(entryId, next.updatedAt, current),
    },
  }
}

export function editBankEntry(data: Subject, entryId: string, patch: BankEdit, clock: Clock): BankResult {
  const bank = data.bank ?? []
  const current = bank.find((entry) => entry.id === entryId)
  if (!current) return { data, reason: 'That entry is no longer in the bank.' }
  const next: BankEntry = {
    ...current,
    ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.body !== undefined ? { body: patch.body } : {}),
    updatedAt: clock.now,
  }
  if (patch.symbols !== undefined) {
    if (patch.symbols && patch.symbols.length) next.symbols = patch.symbols
    else delete next.symbols
  }
  if (patch.appliesWhen !== undefined) {
    if (patch.appliesWhen) next.appliesWhen = patch.appliesWhen
    else delete next.appliesWhen
  }
  if (patch.mistake !== undefined) {
    if (patch.mistake) next.mistake = patch.mistake
    else delete next.mistake
  }
  if (patch.topic !== undefined) {
    if (patch.topic) next.topic = patch.topic
    else delete next.topic
  }
  const parsed = bankEntrySchema.safeParse(next)
  if (!parsed.success) return { data, reason: 'That change would leave the entry incomplete.' }
  return {
    data: { ...data, bank: bank.map((entry) => (entry.id === entryId ? parsed.data : entry)) },
    saved: {
      kind: 'bank',
      label: 'Bank entry edited',
      undo: undoChange(entryId, parsed.data.updatedAt, current),
    },
  }
}

export function removeBankEntry(data: Subject, entryId: string): BankResult {
  const bank = data.bank ?? []
  const index = bank.findIndex((entry) => entry.id === entryId)
  if (index < 0) return { data, reason: 'That entry is no longer in the bank.' }
  const removed = bank[index]!
  const next = bank.filter((entry) => entry.id !== entryId)
  return {
    data: { ...data, bank: next },
    saved: {
      kind: 'bank',
      label: 'Bank entry removed',
      undo: (current) => {
        const live = current.bank ?? []
        if (live.some((entry) => entry.id === removed.id)) return current
        const restored = [...live]
        restored.splice(Math.min(index, restored.length), 0, removed)
        return { ...current, bank: restored }
      },
    },
  }
}
