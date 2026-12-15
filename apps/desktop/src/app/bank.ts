import type { BankEntry, BankKind, BankSource, BankSymbol, DrillOutcome, PackId, Subject } from '../contracts'
import { bankEntry as bankEntrySchema, maxDrillStep } from '../contracts'
import { sittingAllows, type SittingContext } from '../learning'
import { maxMathInput, parseMath } from '../teaching-tools'
import type { BankRefusal, SavedChange } from './change'
import type { Clock } from './memory'
import { ensureBankModule } from './workspace'

// The bank's own cap, separate from the 150 saved items (ADR 12, conflict 6).
export const maxBankEntries = 2000

const bankLock = (data: Subject): string | undefined => {
  const permission = sittingAllows(data, 'bank-edit')
  return permission.allowed ? undefined : permission.refusal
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
  // Add to bank pins the entry at the top of the one Bank module.
  pinned?: boolean
}

export type BankProposal = {
  data: Subject
  saved?: SavedChange
  added: number
  // Why each candidate was left out, counted separately so a teacher can say so plainly.
  // Already in the bank, already proposed twice in this one turn, or not an entry at all.
  duplicates: number
  repeats: number
  invalid: number
  overCap: number
  reason?: string
}
export type BankResult = { data: Subject; saved?: SavedChange; reason?: string }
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
export const greek: Record<string, string> = {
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

export function normalize(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // LaTeX accents name the same symbol as the combining accent: \bar{x}, \bar x → x.
    .replace(/\\(?:bar|overline|hat|widehat|tilde|widetilde|vec)\s*\{?\s*([a-zA-Z])\s*\}?/gi, '$1')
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

// A title is the same name whether it was typed "M S E" or "MSE", so dedupe uses the
// collapsed words search already compares.
function titleKey(text: string): string {
  return field(text).flat
}

// Two entries are the same fact only when their operators agree: `a = b - c` and
// `a = b + c` are different formulas. Other punctuation goes, so "MSE  =  SSE / (n − p)"
// still meets "MSE = SSE / (n - p)". Math delimiters (`$$…$$`, `$…$`) are punctuation here,
// which is what lets a card block meet the bare formula a teacher or the learner stored.
export function bankBodyKey(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[−–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[α-ω]/g, (letter) => ` ${greek[letter] ?? letter} `)
    .replace(/\\[a-zA-Z]+/g, (command) => ` ${command.slice(1)} `)
    .replace(/[^a-z0-9=+\-*/^()_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const bodyKey = bankBodyKey

// A formula entry may keep the caption and symbol notes Add to bank stores after its formula:
// one leading $$…$$ block followed by prose. Only that shape is narrowed to its formula. A body
// with a second display block, or with no leading display block, is read whole, so two
// systems that share a first equation stay two facts.
export function formulaText(body: string): string {
  const trimmed = body.trim()
  if (!trimmed) return ''
  const display = /^\$\$([\s\S]*?)\$\$/.exec(trimmed)
  if (!display || trimmed.slice(display[0].length).includes('$$')) return trimmed
  return display[1]!.trim()
}

// Canonical keys for dedupe: the whole body, plus a formula's own portion on its own. Both
// sides compare the same set, so a bare formula meets a captioned entry either way round.
export function bankBodyKeys(body: string, kind: BankKind): string[] {
  const keys = new Set<string>()
  const whole = bodyKey(body)
  if (whole) keys.add(whole)
  if (kind === 'formula') {
    const formula = bodyKey(formulaText(body))
    if (formula) keys.add(formula)
  }
  return [...keys]
}

// Is this card block already kept? The body is the fact, so it decides on its own, with
// operators kept, ignored delimiters and spacing. A title only names a fact when it was
// authored: the default "<tool> · Formula" is shared by every untitled block, so comparing
// it would merge formulas that have nothing to do with each other.
export function findBankDuplicate(
  entries: BankEntry[],
  fields: { title: string; body: string; titleAuthored: boolean; baseBody?: string; kind: BankKind },
): BankEntry | undefined {
  // Add to bank stores a formula's caption and part lines in its body. The bare formula
  // still names the same fact, so an older entry kept as just the LaTeX meets it, and a
  // new bare card meets an older captioned entry too.
  const kind = fields.kind
  const bodies = new Set(
    [fields.body, fields.baseBody].flatMap((body) => (body ? bankBodyKeys(body, kind) : [])),
  )
  const title = fields.titleAuthored && fields.title.trim() ? titleKey(fields.title) : ''
  return entries.find((entry) => {
    if (bodies.size && bankBodyKeys(entry.body, entry.kind).some((key) => bodies.has(key))) return true
    return !!title && titleKey(entry.title) === title
  })
}

// A structural compare, so Undo can tell this change's result from a later one that
// happens to share its clock tick.
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, i) => deepEqual(value, b[i]))
    )
  }
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  if (keys.length !== Object.keys(right).length) return false
  return keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && deepEqual(left[key], right[key]))
}

// The whole body is indexed, not only its opening: a fact often names the idea in its title
// and explains it deep in a long table or note. Each field is built the first time a query
// actually needs it and cached by entry identity, so a cold search pays only for the fields
// its matches reach (a symbol or title hit never parses every long body).
// Entry objects are replaced, never mutated, so caching by identity is safe.
type FieldName = 'title' | 'body' | 'symbols' | 'context' | 'mistake' | 'source'
type Index = Partial<Record<FieldName, Field>>
const indexes = new WeakMap<BankEntry, Index>()

function indexOf(entry: BankEntry): Index {
  let cached = indexes.get(entry)
  if (!cached) {
    cached = {}
    indexes.set(entry, cached)
  }
  return cached
}

function fieldOf(entry: BankEntry, index: Index, name: FieldName): Field {
  const cached = index[name]
  if (cached) return cached
  let built: Field
  switch (name) {
    case 'title':
      built = field(entry.title)
      break
    case 'body':
      built = field(entry.body)
      break
    case 'symbols':
      built = field((entry.symbols ?? []).map((symbol) => `${symbol.symbol} ${symbol.meaning}`).join(' '))
      break
    case 'context':
      built = field([entry.appliesWhen, entry.topic].filter(Boolean).join(' '))
      break
    case 'source':
      built = field(entry.source.label)
      break
    case 'mistake':
      built = field(entry.mistake ?? '')
      break
  }
  index[name] = built
  return built
}

function matches(target: Field, word: string): boolean {
  if (target.words.includes(word)) return true
  if (word.length < 3) return false
  return target.flat.includes(word) || target.words.some((stored) => stored.startsWith(word) || stored.includes(word))
}

function queryWords(query: string): string[] {
  const accentless = query
    .replace(/\u00a0/g, ' ')
    .replace(/\\(?:bar|overline|hat|widehat|tilde|widetilde|vec)\s*\{?\s*([a-zA-Z])\s*\}?/gi, '$1')
  const parts = accentless
    .trim()
    .split(/\s+/)
    .map((part) => normalize(part).replace(/ /g, ''))
    .filter(Boolean)
  // "M S E" is one name spelled out, not three one-letter words.
  if (parts.length > 1 && parts.every((part) => part.length === 1)) return [parts.join('')]
  return parts
}

export type BankMatch = { id: string; entry: BankEntry; score: number; inTitle: boolean }

// Loose word matching over title, body, symbols, appliesWhen, topic and the learner's
// note about their own mistake. Every word in the query must land somewhere. Title
// matches rank first, then confirmed entries; a note about a mistake ranks below the
// fact itself.
export function searchBank(
  entries: BankEntry[],
  query: string,
  options: { unverifiedOnly?: boolean; limit?: number; subject: SittingContext },
): BankMatch[] {
  const base = options.unverifiedOnly ? entries.filter((entry) => entry.status === 'unverified') : entries
  const pool = base.filter((entry) => sittingAllows(options.subject, 'lookup', { entryId: entry.id }).allowed)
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
      if (matches(fieldOf(entry, index, 'title'), word)) {
        score += 8
        inTitle = true
      } else if (matches(fieldOf(entry, index, 'symbols'), word)) score += 5
      else if (matches(fieldOf(entry, index, 'context'), word)) score += 3
      else if (matches(fieldOf(entry, index, 'body'), word)) score += 2
      else if (matches(fieldOf(entry, index, 'source'), word)) score += 2
      else if (matches(fieldOf(entry, index, 'mistake'), word)) score += 1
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

// Warnings are per entry object and only for an unconfirmed entry, so the list can ask
// 2,000 of them on every render without re-parsing an unchanged formula.
const verification = new WeakMap<BankEntry, BankWarning[]>()

export function verificationWarnings(entry: BankEntry): BankWarning[] {
  const cached = verification.get(entry)
  if (cached) return cached
  const built = entry.status === 'unverified' ? bankEntryWarnings(entry) : []
  verification.set(entry, built)
  return built
}

// A cheap sanity check for a formula or constant, shown later in the verify queue.
// It never blocks saving: a warning means "look at this", not "this is wrong".
//
// The local symbolic engine checks equivalence, not units, so there is no dimension
// warning yet. When a dimension engine lands it appends `kind: 'dimension'` here.
export function bankEntryWarnings(entry: BankEntry): BankWarning[] {
  if (entry.kind !== 'formula' && entry.kind !== 'constant') return []
  const body = formulaText(entry.body)
  if (!body) return []
  const syntax: BankWarning = {
    kind: 'syntax',
    message: 'This does not parse as an equation or expression. Check its brackets, signs and operators.',
  }
  // An equation is checked side by side, so a LaTeX-heavy left side cannot hide a
  // malformed right side. A system of equations checks every side. An empty side is a
  // definite fault however long the body is.
  const sides = body.split('=').map((side) => side.trim())
  if (sides.length > 1 && sides.some((side) => !side)) return [syntax]
  // Past the engine's input limit it cannot judge, so it says nothing rather than accuse.
  if (body.length > maxMathInput) return []
  if (parseMath(body)) return []
  if (sides.length > 1 && sides.every((side) => parseMath(side))) return []
  return [syntax]
}

type Undo = { undo: (data: Subject) => Subject; refusal: (data: Subject) => BankRefusal | undefined }

const changedRefusal: BankRefusal = 'That bank entry changed since, so this can no longer be undone.'
const goneRefusal: BankRefusal = 'That bank entry is no longer in the bank, so this cannot be undone.'
const fullRefusal: BankRefusal = 'The bank is full, so that entry cannot be put back.'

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
    ...(candidate.pinned ? { pinned: true } : {}),
  }
}

// A drill leaves a last-drill hint on the entry, but it is not an edit to the fact: Undo
// compares entries with that hint dropped, so confirming and then drilling still undoes.
function withoutDrill(entry: BankEntry): BankEntry {
  if (!entry.drill) return entry
  const { drill: _drill, ...rest } = entry
  return rest as BankEntry
}

// Undo an insertion. The field's absence is restored as undefined, never by omitting it,
// because callers merge the result. An entry the learner has edited since is left alone.
function undoAdd(added: BankEntry[], wasAbsent: boolean): Undo {
  const byId = new Map(added.map((entry) => [entry.id, entry]))
  const refusal = (data: Subject): BankRefusal | undefined =>
    (data.bank ?? []).some((entry) => {
      const mine = byId.get(entry.id)
      return !!mine && !deepEqual(withoutDrill(entry), withoutDrill(mine))
    })
      ? changedRefusal
      : undefined
  return {
    refusal,
    undo: (data) => {
      if (refusal(data)) return data
      const live = (data.bank ?? []).filter((entry) => !byId.has(entry.id))
      if (!live.length && wasAbsent) return { ...data, bank: undefined }
      return { ...data, bank: live }
    },
  }
}

// Undo a change to one entry, but only while that entry is still exactly what this change
// left. Comparing timestamps alone lets two edits in one clock tick revert each other.
function undoChange(entryId: string, after: BankEntry, before: BankEntry): Undo {
  const refusal = (data: Subject): BankRefusal | undefined => {
    const live = (data.bank ?? []).find((entry) => entry.id === entryId)
    if (!live) return goneRefusal
    return deepEqual(withoutDrill(live), withoutDrill(after)) ? undefined : changedRefusal
  }
  return {
    refusal,
    undo: (data) => {
      if (refusal(data)) return data
      return {
        ...data,
        bank: (data.bank ?? []).map((entry) => (entry.id === entryId ? before : entry)),
      }
    },
  }
}

// Undo a removal in its old place, unless the bank has filled up since: re-inserting there
// would make 2,001 entries, which the subject schema refuses and the save would drop.
function undoRemove(removed: BankEntry, index: number): Undo {
  const refusal = (data: Subject): BankRefusal | undefined => {
    const live = data.bank ?? []
    if (live.some((entry) => entry.id === removed.id)) return undefined
    return live.length >= maxBankEntries ? fullRefusal : undefined
  }
  return {
    refusal,
    undo: (data) => {
      if (refusal(data)) return data
      const live = data.bank ?? []
      if (live.some((entry) => entry.id === removed.id)) return data
      const restored = [...live]
      restored.splice(Math.min(index, restored.length), 0, removed)
      return { ...data, bank: restored }
    },
  }
}

// Older subjects may hold entries the learner added before adding was itself confirmation.
// Those are kept now: the learner's act of adding was the deliberate act, not a suggestion.
// Teacher and import entries are untouched. Returns the same object when nothing changes.
export function migrateLearnerBankEntries(data: Subject): Subject {
  const bank = data.bank
  if (!bank?.some((entry) => entry.by === 'learner' && entry.status === 'unverified')) return data
  return {
    ...data,
    bank: bank.map((entry) =>
      entry.by === 'learner' && entry.status === 'unverified'
        ? { ...entry, status: 'confirmed' as const }
        : entry,
    ),
  }
}

// Teacher turns and equation-sheet imports arrive as candidates (suggestions). They are
// kept unverified until the learner keeps them, and a near-duplicate of something already
// in the bank is skipped rather than kept twice.
export function proposeBankEntries(data: Subject, candidates: BankCandidate[], clock: Clock): BankProposal {
  const locked = bankLock(data)
  if (locked) return { data, added: 0, duplicates: 0, repeats: 0, invalid: 0, overCap: 0, reason: locked }
  const bank = data.bank ?? []
  const titles = new Set(bank.map((entry) => titleKey(entry.title)))
  const bodies = new Set(bank.flatMap((entry) => bankBodyKeys(entry.body, entry.kind)))
  // What this turn already proposed, kept apart from the bank's own keys: a repeat is
  // "already there", never "already in your bank".
  const repeatedTitles = new Set<string>()
  const repeatedBodies = new Set<string>()
  const added: BankEntry[] = []
  let duplicates = 0
  let repeats = 0
  let invalid = 0
  let overCap = 0
  for (const candidate of candidates) {
    const parsed = bankEntrySchema.safeParse(candidateEntry(candidate, clock, 'unverified'))
    if (!parsed.success) {
      invalid++
      continue
    }
    const title = titleKey(parsed.data.title)
    const bodyKeys = bankBodyKeys(parsed.data.body, parsed.data.kind)
    if (repeatedTitles.has(title) || bodyKeys.some((key) => repeatedBodies.has(key))) {
      repeats++
      continue
    }
    if (titles.has(title) || bodyKeys.some((key) => bodies.has(key))) {
      duplicates++
      continue
    }
    if (bank.length + added.length >= maxBankEntries) {
      overCap++
      continue
    }
    titles.add(title)
    for (const key of bodyKeys) {
      bodies.add(key)
      repeatedBodies.add(key)
    }
    repeatedTitles.add(title)
    added.push(parsed.data)
  }
  const reason = [
    duplicates ? `${duplicates} ${duplicates === 1 ? 'was' : 'were'} already in your bank.` : '',
    repeats ? `${repeats} ${repeats === 1 ? 'was' : 'were'} already there.` : '',
    invalid ? `${invalid} did not have everything a bank entry needs.` : '',
    overCap ? `${overCap} did not fit: the bank holds at most 2,000 entries.` : '',
  ]
    .filter(Boolean)
    .join(' ')
  if (!added.length) {
    return { data, added: 0, duplicates, repeats, invalid, overCap, ...(reason ? { reason } : {}) }
  }
  return {
    data: { ...data, bank: [...bank, ...added] },
    saved: {
      kind: 'bank',
      label: added.length === 1 ? 'Added 1 bank entry' : `Added ${added.length} bank entries`,
      ...undoAdd(added, data.bank === undefined),
    },
    added: added.length,
    duplicates,
    repeats,
    invalid,
    overCap,
    ...(reason ? { reason } : {}),
  }
}

// The learner's own entry. Adding it is the learner's deliberate act, so it is kept
// (confirmed) as soon as it is added. Teacher proposals go through `proposeBankEntries`
// and stay suggestions until the learner keeps them.
export function addBankEntry(
  data: Subject,
  candidate: BankCandidate,
  clock: Clock,
  confirm: boolean,
): BankResult {
  const locked = bankLock(data)
  if (locked) return { data, reason: locked }
  const bank = data.bank ?? []
  if (bank.length >= maxBankEntries) {
    return {
      data,
      reason: `The bank holds at most 2,000 entries. Remove one before adding another.`,
    }
  }
  const parsed = bankEntrySchema.safeParse(candidateEntry(candidate, clock, confirm ? 'confirmed' : 'unverified'))
  if (!parsed.success) return { data, reason: 'That entry is missing something a bank entry needs.' }
  // Add to bank shows the entry inside the subject's one Bank module, opening or restoring
  // it. Undo takes back the bank entry; the (now possibly empty) Bank module stays on the desk.
  const added: Subject = { ...data, bank: [...bank, parsed.data] }
  const shown = ensureBankModule(added, clock.now)
  return {
    data: shown.data,
    saved: {
      kind: 'bank',
      label: 'Bank entry added',
      ...undoAdd([parsed.data], data.bank === undefined),
    },
  }
}

// Pinning is a desk convenience, not a change to the fact: status and updatedAt stay put.
// Only a kept entry belongs in the working set: an unverified suggestion is not the
// learner's yet, so pinning it would put untrusted data where they expect their own facts.
export function pinBankEntry(data: Subject, entryId: string, pinned = true): BankResult {
  const locked = bankLock(data)
  if (locked) return { data, reason: locked }
  const bank = data.bank ?? []
  const current = bank.find((entry) => entry.id === entryId)
  if (!current) return { data, reason: 'That entry is no longer in the bank.' }
  if (current.status !== 'confirmed') {
    return { data, reason: 'Keep that entry before pinning it.' }
  }
  if (!!current.pinned === pinned) return { data }
  const next: BankEntry = { ...current }
  if (pinned) next.pinned = true
  else delete next.pinned
  return {
    data: { ...data, bank: bank.map((entry) => (entry.id === entryId ? next : entry)) },
    saved: {
      kind: 'bank',
      label: pinned ? 'Pinned in your bank' : 'Unpinned from your working set',
      ...undoChange(entryId, next, current),
    },
  }
}

export function confirmBankEntry(data: Subject, entryId: string, clock: Clock): BankResult {
  const locked = bankLock(data)
  if (locked) return { data, reason: locked }
  const bank = data.bank ?? []
  const current = bank.find((entry) => entry.id === entryId)
  if (!current) return { data, reason: 'That entry is no longer in the bank.' }
  if (current.status === 'confirmed') return { data, reason: 'That entry is already kept.' }
  const next: BankEntry = { ...current, status: 'confirmed', updatedAt: clock.now }
  return {
    data: { ...data, bank: bank.map((entry) => (entry.id === entryId ? next : entry)) },
    saved: {
      kind: 'bank',
      label: 'Bank entry kept',
      ...undoChange(entryId, next, current),
    },
  }
}

export function editBankEntry(data: Subject, entryId: string, patch: BankEdit, clock: Clock): BankResult {
  const locked = bankLock(data)
  if (locked) return { data, reason: locked }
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
  // Editing is the learner's own act too, so it never drops a kept entry back to a
  // suggestion. An unverified proposal stays unverified until the learner keeps it.
  const entry: BankEntry = parsed.data
  return {
    data: { ...data, bank: bank.map((item) => (item.id === entryId ? entry : item)) },
    saved: {
      kind: 'bank',
      label: 'Bank entry edited',
      ...undoChange(entryId, entry, current),
    },
  }
}

export function removeBankEntry(data: Subject, entryId: string): BankResult {
  const locked = bankLock(data)
  if (locked) return { data, reason: locked }
  const bank = data.bank ?? []
  const index = bank.findIndex((entry) => entry.id === entryId)
  if (index < 0) return { data, reason: 'That entry is no longer in the bank.' }
  const removed = bank[index]!
  const next = bank.filter((entry) => entry.id !== entryId)
  return {
    // An empty bank leaves the field unset, the same way undoing the first add does.
    data: { ...data, bank: next.length ? next : undefined },
    saved: {
      kind: 'bank',
      label: 'Bank entry removed',
      ...undoRemove(removed, index),
    },
  }
}

// A drill is a memory aid, not evidence: this records only the outcome, when and the rung
// it reached, so the next review can climb the ladder and the next drill can put misses
// first. The entry's fact, status and updatedAt stay put.
// Only what the drill may show can be drilled: an unverified entry is untrusted data, and
// a table is a lookup rather than something to recall.
export function recordDrillOutcome(
  data: Subject,
  entryId: string,
  outcome: DrillOutcome,
  clock: Clock,
): BankResult {
  const permission = sittingAllows(data, 'bank-open')
  if (!permission.allowed) return { data, reason: permission.refusal }
  const bank = data.bank ?? []
  const current = bank.find((entry) => entry.id === entryId)
  if (!current) return { data, reason: 'That entry is no longer in the bank.' }
  if (current.status !== 'confirmed') {
    return { data, reason: 'That entry is not kept yet, so it cannot be drilled.' }
  }
  if (current.kind === 'table') return { data, reason: 'A table is not a recall item, so it cannot be drilled.' }
  const parsed = bankEntrySchema.safeParse({
    ...current,
    drill: { at: clock.now, outcome, step: nextDrillStep(current.drill, outcome) },
  })
  if (!parsed.success) return { data, reason: 'That drill could not be recorded on this entry.' }
  return {
    data: { ...data, bank: bank.map((entry) => (entry.id === entryId ? parsed.data : entry)) },
    saved: drilledChange(1),
  }
}

// A clean right climbs a rung, and a miss of any kind returns to the first: the checker's
// wrong, the learner's own "I didn't", and showing the answer all say the same thing. A
// self-marked right holds, because the learner's own mark is not the local checker's clean
// right. Old drills read as rung 0.
function nextDrillStep(drill: BankEntry['drill'] | undefined, outcome: DrillOutcome) {
  const step = drill?.step ?? 0
  if (outcome === 'correct') return Math.min(maxDrillStep, step + 1)
  if (outcome === 'wrong' || outcome === 'self-wrong') return 0
  return step
}

// The one History chip a drill leaves, with no Undo: a drill only orders the next one.
export function drilledChange(count: number): SavedChange {
  return { kind: 'drill', label: count === 1 ? 'Drilled 1 entry' : `Drilled ${count} entries` }
}
