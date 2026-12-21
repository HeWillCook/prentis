import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import katex from 'katex'
import { Search } from 'lucide-react'
import type { BankEntry, BankSymbol } from '../contracts'
import { activeSitting, drillableEntries, normalize, outsideSitting, searchBank, sittingAllows, type SittingContext } from '../app'
import { AnnotatedEquation, formulaPigments } from './AnnotatedEquation'
import { MarkdownText, MathText } from './MathText'
import './bank-common.css'
import './bank-module.css'

import type { DrillActions } from './BankDrill'
const BankDrill = lazy(() => import('./BankDrill').then(module => ({ default: module.BankDrill })))

export type BankModuleRequest = {
  query: string
  nonce: number
  focus?: boolean
}

export type BankModuleHighlight = {
  entryId: string
  nonce: number
  /** Scroll, expand and move keyboard focus to the entry (every way of reaching it in the Bank). */
  focus?: boolean
  /** Expanding it is reading it, so a confirmed entry records reference help like a click. */
  read?: boolean
}

type UndoRow = {
  entryId: string
  token: string
  title: string
  verb: 'Removed' | 'Kept'
  group: 'suggested' | 'working' | 'kept'
  index: number
  nonce: number
}

const inlineUndoMs = 10_000

type Folded = { folded: string; start: number[]; end: number[] }

// The same normalization `searchBank` uses for stored text, with each normalized character
// mapped back to its span in the original text so highlights land on Greek letters, LaTeX
// commands and accented symbols alike.
function foldedText(text: string): Folded {
  let folded = ''
  const start: number[] = []
  const end: number[] = []
  const emit = (out: string, from: number, to: number) => {
    for (const ch of out) {
      folded += ch
      start.push(from)
      end.push(to)
    }
  }
  const accent = /\\(?:bar|overline|hat|widehat|tilde|widetilde|vec)\s*\{?\s*([a-zA-Z])\s*\}?/gi
  let i = 0
  while (i < text.length) {
    accent.lastIndex = i
    const accented = accent.exec(text)
    if (accented && accented.index === i) {
      emit(normalize(accented[0]), i, i + accented[0].length)
      i += accented[0].length
      continue
    }
    if (text[i] === '\\') {
      const command = /^\\[a-zA-Z]+/.exec(text.slice(i))
      if (command) {
        emit(' ' + normalize(command[0]) + ' ', i, i + command[0].length)
        i += command[0].length
        continue
      }
    }
    const code = text.codePointAt(i)!
    const char = String.fromCodePoint(code)
    const plain = char.normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    if (/[α-ω]/.test(plain)) {
      emit(' ' + normalize(char) + ' ', i, i + char.length)
    } else if (/^[a-z0-9]+$/.test(plain)) {
      emit(plain, i, i + char.length)
    } else {
      emit(' ', i, i + char.length)
    }
    i += char.length
  }
  return { folded, start, end }
}

function highlightTerms(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean)
}

function HighlightedText({ text, terms }: { text: string; terms: string[] }): ReactNode {
  if (!terms.length) return text
  const { folded, start, end } = foldedText(text)
  const ranges: [number, number][] = []
  for (const term of terms) {
    let from = 0
    while (term && from <= folded.length) {
      const found = folded.indexOf(term, from)
      if (found < 0) break
      const first = start[found] ?? 0
      const endIndex = found + term.length
      const last = endIndex - 1
      const finish = last >= 0 && last < end.length ? end[last]! : text.length
      ranges.push([first, Math.max(first + 1, finish)])
      from = found + term.length
    }
  }
  if (!ranges.length) return text
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }
  const out: ReactNode[] = []
  let cursor = 0
  merged.forEach(([rangeStart, rangeEnd], i) => {
    if (rangeStart > cursor) out.push(text.slice(cursor, rangeStart))
    out.push(<mark key={i}>{text.slice(rangeStart, rangeEnd)}</mark>)
    cursor = rangeEnd
  })
  if (cursor < text.length) out.push(text.slice(cursor))
  return out
}

function snippetOf(entry: BankEntry, terms: string[]): string {
  const candidates = [
    entry.body,
    (entry.symbols ?? []).map((symbol) => `${symbol.symbol}: ${symbol.meaning}`).join(' · '),
    entry.appliesWhen ?? '',
    entry.topic ?? '',
    entry.mistake ?? '',
    entry.source.label,
  ]
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const findHit = (text: string) => {
    const { folded, start } = foldedText(text)
    for (const term of terms) {
      const found = term ? folded.indexOf(term) : -1
      if (found >= 0) return start[found] ?? 0
    }
    return -1
  }
  const text = candidates.find((candidate) => findHit(candidate) >= 0) ?? candidates[0] ?? ''
  if (!terms.length || text.length <= 220) return text.slice(0, 240)
  const hit = findHit(text)
  if (hit < 0) return text.slice(0, 220) + (text.length > 220 ? '…' : '')
  const from = Math.max(0, hit - 70)
  const to = Math.min(text.length, hit + 160)
  return (from > 0 ? '…' : '') + text.slice(from, to) + (to < text.length ? '…' : '')
}

function parsesAsDisplayLatex(source: string): boolean {
  try {
    if (source.length > 2400) return false
    katex.renderToString(source, {
      trust: false,
      strict: 'ignore',
      maxSize: 10,
      maxExpand: 300,
      throwOnError: true,
      displayMode: true,
    })
    return true
  } catch {
    return false
  }
}

// A body with no delimiters is only one formula when it looks like LaTeX/plain math and
// KaTeX can actually set it. Prose sentences and markdown lists stay with MarkdownText.
function isPureFormula(body: string): boolean {
  const trimmed = body.trim()
  if (!trimmed || trimmed.includes('$')) return false
  if (/^\s*(?:[-*+]|\d+\.|#|>|`)/m.test(trimmed)) return false
  if (!/[\\=^_{}\d+\-*/<>]/.test(trimmed)) return false
  if (!/\\[a-zA-Z]{2,}/.test(trimmed)) {
    if (/\n/.test(trimmed)) return false
    const words = trimmed.match(/[A-Za-z]{3,}/g) ?? []
    if (
      words.some(
        (word) => word === word.toLowerCase() && !/^(sin|cos|tan|cot|sec|csc|log|ln|exp|min|max|det|lim)$/.test(word),
      )
    )
      return false
  }
  return parsesAsDisplayLatex(trimmed)
}

type FormulaBody =
  | { annotated: true; latex: string; rest: string }
  | { annotated: false }

function formulaBody(entry: BankEntry, open: boolean): FormulaBody {
  if (!open || entry.kind !== 'formula' || !entry.symbols?.length) return { annotated: false }
  const trimmed = entry.body.trim()
  const display = /^\$\$([\s\S]*?)\$\$/.exec(trimmed)
  if (display) {
    const latex = display[1]!.trim()
    const rest = trimmed.slice(display[0].length)
    if (!latex || rest.includes('$$') || !parsesAsDisplayLatex(latex)) return { annotated: false }
    return { annotated: true, latex, rest: rest.trim() }
  }
  if (!isPureFormula(trimmed)) return { annotated: false }
  return { annotated: true, latex: trimmed, rest: '' }
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Beat-added bodies repeat each symbol meaning in a part bullet. The coloured legend
// covers those meanings, so the annotated view shows the legend instead of the duplicate
// and keeps the part's role/note there rather than dropping it.
function bulletListsSymbol(line: string, symbol: BankSymbol): boolean {
  if (!/^\s*[-*]\s+/.test(line)) return false
  return new RegExp(`\\$\\s*${escapeRegex(symbol.symbol)}\\s*\\$`).test(line) && line.includes(symbol.meaning)
}

function partBulletDetail(line: string, symbol: BankSymbol): string | undefined {
  if (!bulletListsSymbol(line, symbol)) return undefined
  const colon = line.indexOf('**:')
  if (colon < 0) return undefined
  const detail = line.slice(colon + 3).trim()
  return detail || undefined
}

// A Beat part bullet reads `- **$x$ (label)**: detail`. Only that shape is folded into the
// legend; a learner's own bullet about a symbol keeps all of its words in the body.
function isPartBullet(line: string, symbol: BankSymbol): boolean {
  return bulletListsSymbol(line, symbol) && line.includes('**:')
}

// The plain symbols list is a duplicate only when the body already lists every symbol.
function bodyListsSymbols(body: string, symbols: readonly BankSymbol[]): boolean {
  const lines = body.split('\n')
  return symbols.every((symbol) => lines.some((line) => bulletListsSymbol(line, symbol)))
}

function withoutPartBullets(rest: string, symbols: readonly BankSymbol[]): string {
  if (!rest) return ''
  const lines = rest.split('\n')
  const kept = lines.filter((line) => !symbols.some((symbol) => isPartBullet(line, symbol)))
  if (kept.length === lines.length) return rest
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function partDetail(body: string, symbol: BankSymbol): string | undefined {
  for (const line of body.split('\n')) {
    const detail = partBulletDetail(line, symbol)
    if (detail) return detail
  }
  return undefined
}

// Beat formula bullets join role and note with an em dash. The edit form and saved older
// bodies can also use an en dash or double hyphen, so those separators split the detail
// into blocks instead of appearing as punctuation under the symbol meaning. A single
// hyphen stays untouched because it may be a minus sign or part of a word.
const detailSeparator = /\s*—\s*|(?:^|\s+)–\s+|(?:^|\s+)--\s+/

function splitDetail(detail: string): { role: string; notes: string[] } {
  const parts = detail
    .split(detailSeparator)
    .map((part) => part.trim())
    .filter(Boolean)
  if (!parts.length) return { role: detail.trim(), notes: [] }
  return { role: parts[0]!, notes: parts.slice(1) }
}

function symbolColor(symbol: BankSymbol, index: number) {
  return symbol.color ?? formulaPigments[index % formulaPigments.length]!
}

function orderedEntries(
  query: string,
  confirmedEntries: readonly BankEntry[],
  unconfirmedEntries: readonly BankEntry[],
  lookupOnly: boolean | undefined,
  subject: SittingContext,
): BankEntry[] {
  if (highlightTerms(query).length) {
    const confirmed = searchBank([...confirmedEntries], query, { subject }).map((match) => match.entry)
    if (lookupOnly) return confirmed
    const unconfirmed = searchBank([...unconfirmedEntries], query, { subject }).map((match) => match.entry)
    return [...confirmed, ...unconfirmed]
  }
  const byPinThenTime = (list: readonly BankEntry[]) =>
    [...list].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt - a.createdAt)
  return [...byPinThenTime(confirmedEntries), ...byPinThenTime(unconfirmedEntries)]
}

function pagedShown(
  ordered: readonly BankEntry[],
  revealId?: string,
): { confirmedShown: BankEntry[]; unconfirmedShown: BankEntry[]; shown: BankEntry[] } {
  const confirmedShown = ordered.filter((entry) => entry.status === 'confirmed').slice(0, 200)
  const unconfirmedShown = ordered.filter((entry) => entry.status !== 'confirmed').slice(0, 200)
  if (revealId) {
    const target = ordered.find((entry) => entry.id === revealId)
    if (target?.status === 'confirmed' && !confirmedShown.some((entry) => entry.id === target.id)) {
      confirmedShown.push(target)
    }
    if (target?.status !== 'confirmed' && target && !unconfirmedShown.some((entry) => entry.id === target.id)) {
      unconfirmedShown.push(target)
    }
  }
  return { confirmedShown, unconfirmedShown, shown: [...confirmedShown, ...unconfirmedShown] }
}

export function BankModule({
  entries: rawEntries,
  drill,
  onSheet,
  request,
  highlight,
  onClose,
  onEntryRead,
  onRemove,
  onConfirm,
  onPin,
  onUndo,
  tokenFor,
  undone,
  onRevealHandled,
  onHighlightHandled,
  onHistory,
  lookupOnly,
  subject,
}: {
  entries: readonly BankEntry[]
  drill?: Pick<DrillActions, 'record' | 'finish'>
  onSheet?: () => void
  /** The sitting context: during a sitting only entries on the saved sheet are readable. */
  subject?: SittingContext
  request?: BankModuleRequest
  highlight?: BankModuleHighlight
  onClose: () => void
  /** Called when the learner reads a kept entry: expanding it, or keeping it while expanded. */
  onEntryRead?: (entry: BankEntry) => void
  /** Removes an entry through the room's saved-change plumbing; returns a refusal in words. */
  onRemove?: (entryId: string) => string | undefined
  /** Keeps a suggestion through the room's saved-change plumbing; returns a refusal in words. */
  onConfirm?: (entryId: string) => string | undefined
  /** Pins or unpins a working-set entry; returns a refusal in words. */
  onPin?: (entryId: string, pinned: boolean) => string | undefined
  /** The token of the latest undoable change to an entry, so its row can name that exact change. */
  tokenFor?: (entryId: string) => string | undefined
  /** Undoes exactly the change this token announced; returns a refusal in words. */
  onUndo?: (token: string) => string | undefined
  /** History undid this exact change, so its inline row clears wherever it is mounted. */
  undone?: { token: string; nonce: number }
  /** The reveal has been handled once; the room consumes it so a remount cannot replay it. */
  onRevealHandled?: (nonce: number) => void
  /** Older name for the same acknowledgement, kept for callers that only reveal entries. */
  onHighlightHandled?: (nonce: number) => void
  /** Opens the room's saved-change History, when the host offers it. */
  onHistory?: () => void
  /** During an open attempt the bank's search answers lookups from kept entries only. */
  lookupOnly?: boolean
}) {
  const [drilling, setDrilling] = useState(false)
  const drillButton = useRef<HTMLButtonElement>(null)
  const sitting = subject ?? outsideSitting
  const entries = useMemo(
    () => rawEntries.filter((entry) => sittingAllows(sitting, 'lookup', { entryId: entry.id }).allowed),
    [rawEntries, sitting],
  )
  const [query, setQuery] = useState(request?.query ?? '')
  const [appliedQuery, setAppliedQuery] = useState(request?.query ?? '')
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [activeSymbol, setActiveSymbol] = useState<{ entryId: string; part: number }>()
  const [flash, setFlash] = useState<{ id: string; nonce: number }>()
  const [notice, setNotice] = useState<{ id: string; message: string }>()
  const [actionError, setActionError] = useState<string>()
  const [undoRow, setUndoRow] = useState<UndoRow>()
  const undoNonce = useRef(0)
  const undoButton = useRef<HTMLButtonElement>(null)
  const undoLineRef = useRef<HTMLParagraphElement>(null)
  const pendingFocus = useRef<{ entryId?: string; element?: HTMLElement } | undefined>(undefined)
  const restoreFocus = useRef<string | undefined>(undefined)
  const revealFocus = useRef<string | undefined>(undefined)
  // The revealed entry's own active-row scroll is skipped; the flash does that scroll.
  const skipActiveScroll = useRef<string | undefined>(undefined)
  const revealInFlight = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const items = useRef(new Map<string, HTMLElement>())
  const controls = useRef(new Map<string, HTMLButtonElement>())
  const order = useRef<string[]>([])
  const lastRequest = useRef<number | undefined>(undefined)
  const lastHighlight = useRef<number | undefined>(undefined)

  // Typing waits a moment before searching a full bank; /f and highlighting apply at once.
  useEffect(() => {
    if (query === appliedQuery) return
    const timer = window.setTimeout(() => setAppliedQuery(query), 120)
    return () => window.clearTimeout(timer)
  }, [query, appliedQuery])

  function commitQuery(next: string) {
    setQuery(next)
    setAppliedQuery(next)
    setActive(0)
  }

  const terms = useMemo(() => highlightTerms(appliedQuery), [appliedQuery])
  const searching = terms.length > 0
  const confirmedEntries = useMemo(() => entries.filter((entry) => entry.status === 'confirmed'), [entries])
  const unconfirmedEntries = useMemo(() => entries.filter((entry) => entry.status !== 'confirmed'), [entries])
  const ordered = useMemo(
    () => orderedEntries(appliedQuery, confirmedEntries, unconfirmedEntries, lookupOnly, sitting),
    [appliedQuery, confirmedEntries, lookupOnly, sitting, unconfirmedEntries],
  )
  // Keep the module responsive on a full 2,000-entry bank: show up to 200 of each group,
  // so kept entries can never bury the suggested section. A revealed entry is always kept
  // in view even when it sits past that page.
  const { confirmedShown, unconfirmedShown, shown } = pagedShown(ordered, highlight?.entryId)
  const removedRow = undoRow?.verb === 'Removed' ? undoRow : undefined
  const keptRow = undoRow?.verb === 'Kept' ? undoRow : undefined
  const hiddenId = removedRow?.entryId
  const visibleShown = hiddenId ? shown.filter((entry) => entry.id !== hiddenId) : shown
  const visibleConfirmed = visibleShown.filter((entry) => entry.status === 'confirmed')
  const workingEntries = visibleConfirmed.filter((entry) => entry.pinned)
  const keptEntries = visibleConfirmed.filter((entry) => !entry.pinned)
  const suggestedEntries = visibleShown.filter((entry) => entry.status !== 'confirmed')
  useEffect(() => {
    order.current = visibleShown.map((entry) => entry.id)
  })

  // After Keep or Remove the row is replaced in place by an Undo row. Focus moves to that
  // Undo button; the next Bank action or ten seconds later the row clears, handing focus
  // to the entry's own control (or the next row, or the search field) only when it was in
  // the row.
  useEffect(() => {
    if (!undoRow) return
    const timer = window.setTimeout(() => clearUndo(undoRow, true), inlineUndoMs)
    return () => window.clearTimeout(timer)
  }, [undoRow?.nonce])
  useEffect(() => {
    if (!undoRow) return
    undoButton.current?.focus()
  }, [undoRow?.nonce])
  useEffect(() => {
    if (!undone || !undoRow || undoRow.token !== undone.token) return
    clearUndo(undoRow, true)
  }, [undone?.nonce])
  useEffect(() => {
    if (undoRow || !pendingFocus.current) return
    const plan = pendingFocus.current
    pendingFocus.current = undefined
    const control = plan.entryId ? controls.current.get(plan.entryId) : undefined
    const target = control ?? plan.element ?? input.current
    target?.focus({ preventScroll: true })
  }, [undoRow, entries])
  useEffect(() => {
    const id = restoreFocus.current
    if (!id || undoRow) return
    if (!visibleShown.some((entry) => entry.id === id)) return
    restoreFocus.current = undefined
    controls.current.get(id)?.focus({ preventScroll: true })
  }, [entries, undoRow, visibleShown])

  // Focus before the newly mounted search box is painted, including after lazy loading.
  useLayoutEffect(() => {
    if (!request || lastRequest.current === request.nonce) return
    lastRequest.current = request.nonce
    commitQuery(request.query)
    if (request.focus !== false) input.current?.focus({ preventScroll: true })
    // The reveal is consumed once here too, so a remount with the same request cannot
    // replay it and steal focus again.
    onRevealHandled?.(request.nonce)
  }, [request])

  useEffect(() => {
    if (active < visibleShown.length) return
    setActive(visibleShown.length ? visibleShown.length - 1 : 0)
  }, [active, visibleShown.length])

  useEffect(() => {
    if (!highlight || lastHighlight.current === highlight.nonce) return
    lastHighlight.current = highlight.nonce
    const id = highlight.entryId
    commitQuery('')
    setExpanded((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
    setUndoRow(undefined)
    // The cleared ordering, not the searched one, decides the active row this render.
    const cleared = pagedShown(orderedEntries('', confirmedEntries, unconfirmedEntries, lookupOnly, sitting), id)
    const index = cleared.shown.findIndex((entry) => entry.id === id)
    setActive(Math.max(0, index))
    setFlash({ id, nonce: highlight.nonce })
    skipActiveScroll.current = id
    revealInFlight.current = true
    if (highlight.focus) revealFocus.current = id
    if (highlight.read) {
      const target = entries.find((entry) => entry.id === id)
      if (target?.status === 'confirmed') onEntryRead?.(target)
    }
    // The reveal is consumed once here; a remount with the same highlight must not read,
    // expand or focus it again.
    onRevealHandled?.(highlight.nonce)
    onHighlightHandled?.(highlight.nonce)
  }, [highlight])

  // The flash clears on its own clock; consuming the reveal above must not cancel it.
  useEffect(() => {
    if (!flash) return
    const { id, nonce } = flash
    const timer = window.setTimeout(() => {
      setFlash((current) => (current?.id === id && current.nonce === nonce ? undefined : current))
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [flash?.id, flash?.nonce])

  useEffect(() => {
    const current = visibleShown[active]
    if (!current) return
    // The reveal scrolls its own entry; the active-row effect must not scroll the first
    // entry back under it on that commit. Clearing the skip when the flash runs means an
    // unchanged active row never latches the flag onto the next ArrowDown.
    if (revealInFlight.current) return
    if (skipActiveScroll.current === current.id) {
      skipActiveScroll.current = undefined
      return
    }
    items.current.get(current.id)?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  useEffect(() => {
    if (!flash) return
    const node = items.current.get(flash.id)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    node?.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
    revealInFlight.current = false
    if (skipActiveScroll.current === flash.id) skipActiveScroll.current = undefined
    if (revealFocus.current === flash.id) {
      revealFocus.current = undefined
      controls.current.get(flash.id)?.focus({ preventScroll: true })
    }
  }, [flash])

  function markActiveSymbol(entryId: string, part: number | undefined) {
    setActiveSymbol((current) => {
      if (part === undefined) return current?.entryId === entryId ? undefined : current
      if (current?.entryId === entryId && current.part === part) return current
      return { entryId, part }
    })
  }

  function toggle(entry: BankEntry) {
    const opening = !expanded.has(entry.id)
    if (!opening && activeSymbol?.entryId === entry.id) setActiveSymbol(undefined)
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(entry.id)) next.delete(entry.id)
      else next.add(entry.id)
      return next
    })
    if (opening && entry.status === 'confirmed') onEntryRead?.(entry)
  }

  function keyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((current) => (visibleShown.length ? Math.min(visibleShown.length - 1, current + 1) : 0))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current) => Math.max(0, current - 1))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const current = visibleShown[active]
      if (!current) return
      toggle(current)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (query) commitQuery('')
      else onClose()
    }
  }

  const lookupPermission = sittingAllows(sitting, 'lookup')
  const refusal = !lookupPermission.allowed ? lookupPermission.refusal : undefined
  const status = searching
    ? ordered.length
      ? `${ordered.length} ${ordered.length === 1 ? 'match' : 'matches'} of ${entries.length}` +
        (ordered.length > shown.length ? ` · showing ${shown.length}` : '')
      : refusal ?? `No matches of ${entries.length}`
    : entries.length
      ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} · ${entries.filter((entry) => entry.pinned && entry.status === 'confirmed').length} pinned` +
        (ordered.length > shown.length ? ` · showing ${shown.length}` : '')
      : refusal ?? ''

  function escapeOutsideInput(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.target === input.current) return
    event.preventDefault()
    event.stopPropagation()
    if (query) commitQuery('')
    else onClose()
  }

  function placementFor(entry: BankEntry, action: 'remove' | 'keep'): Pick<UndoRow, 'group' | 'index'> {
    const suggested = action === 'keep' || entry.status !== 'confirmed'
    if (suggested) {
      const list = unconfirmedShown.filter((item) => item.id !== hiddenId)
      return { group: 'suggested', index: Math.max(0, list.findIndex((item) => item.id === entry.id)) }
    }
    const group = entry.pinned ? 'working' : 'kept'
    const list = confirmedShown.filter(
      (item) => item.id !== hiddenId && (group === 'working') === !!item.pinned,
    )
    return { group, index: Math.max(0, list.findIndex((item) => item.id === entry.id)) }
  }

  function rememberUndo(entry: BankEntry, verb: 'Removed' | 'Kept', placement: Pick<UndoRow, 'group' | 'index'>) {
    if (!onUndo) return
    const token = tokenFor ? tokenFor(entry.id) : entry.id
    if (!token) return
    setActionError(undefined)
    setUndoRow({
      entryId: entry.id,
      token,
      title: entry.title,
      verb,
      ...placement,
      nonce: ++undoNonce.current,
    })
  }

  // The next entry control after a row that is going away, or the search field.
  function controlAfter(node: Element | null): HTMLElement | undefined {
    if (!node) return undefined
    let current: Element | null = node
    while (current) {
      const siblings: Element | null = current.nextElementSibling
      for (let next = siblings; next; next = next.nextElementSibling) {
        const control = next.matches('button.bank-module-toggle')
          ? (next as HTMLElement)
          : next.querySelector<HTMLElement>('button.bank-module-toggle')
        if (control) return control
      }
      const parent: HTMLElement | null = current.parentElement
      if (!parent || parent.classList.contains('bank-module')) break
      current = parent
    }
    return undefined
  }

  // Clearing a row moves focus only when it was inside that row: to its own entry, else the
  // next row, else the search field. A click elsewhere never has its focus taken away.
  function clearUndo(row: UndoRow, moveFocus: boolean) {
    const hadFocus = !!undoLineRef.current?.contains(document.activeElement)
    if (moveFocus && hadFocus) {
      const own = controls.current.get(row.entryId)
      pendingFocus.current = own
        ? { entryId: row.entryId }
        : { element: controlAfter(undoLineRef.current) ?? input.current ?? undefined }
    }
    setUndoRow(undefined)
  }

  function undoLast() {
    if (!undoRow) return
    if (!onUndo) {
      clearUndo(undoRow, true)
      return
    }
    const refusal = onUndo(undoRow.token)
    if (refusal) {
      setActionError(refusal)
      clearUndo(undoRow, true)
      return
    }
    restoreFocus.current = undoRow.entryId
    setUndoRow(undefined)
  }

  const undoLine = (undo: UndoRow) => (
    <p className="bank-inline-undo" role="status" ref={undoLineRef}>
      <span>
        {undo.verb} <MathText bareMath>{undo.title}</MathText>
      </span>
      {' · '}
      <button type="button" ref={undoButton} className="bank-undo-btn" onClick={undoLast}>
        Undo
      </button>
    </p>
  )

  const renderUndoRow = (undo: UndoRow) => (
    <article key={'undo-' + undo.entryId + '-' + undo.nonce} className="bank-module-entry bank-module-undo">
      {undoLine(undo)}
    </article>
  )

  const renderEntry = (entry: BankEntry, index: number) => {
    const open = expanded.has(entry.id)
    const titleId = 'bank-module-title-' + entry.id
    const bodyId = 'bank-module-body-' + entry.id
    const titleIsMath = /[$\\]|[_^]\{/.test(entry.title)
    const suggested = entry.status !== 'confirmed'
    const formula = formulaBody(entry, open)
    const formulaSymbols = formula.annotated ? entry.symbols ?? [] : []
    const activeFormulaPart = activeSymbol?.entryId === entry.id ? activeSymbol.part : undefined
    const formulaRest = formula.annotated ? withoutPartBullets(formula.rest, formulaSymbols) : ''
    const duplicateSymbols =
      !!entry.symbols?.length && !formula.annotated && bodyListsSymbols(entry.body, entry.symbols)
    const parts = formulaSymbols.map((symbol, i) => ({
      symbol: symbol.symbol,
      label: symbol.meaning,
      color: symbolColor(symbol, i),
    }))
    const remove = () => {
      if (!onRemove) return
      const placement = placementFor(entry, 'remove')
      const refusal = onRemove(entry.id)
      setNotice(refusal ? { id: entry.id, message: refusal } : undefined)
      if (!refusal) rememberUndo(entry, 'Removed', placement)
    }
    const keep = () => {
      if (!onConfirm) return
      const placement = placementFor(entry, 'keep')
      const refusal = onConfirm(entry.id)
      setNotice(refusal ? { id: entry.id, message: refusal } : undefined)
      if (refusal) return
      // Keeping an entry that is already open is still reading it as a reference for an
      // open attempt; the room applies the same lookup rule as expanding a kept entry.
      if (expanded.has(entry.id)) onEntryRead?.({ ...entry, status: 'confirmed' })
      rememberUndo(entry, 'Kept', placement)
    }
    const pin = () => {
      if (!onPin) return
      const refusal = onPin(entry.id, !entry.pinned)
      setNotice(refusal ? { id: entry.id, message: refusal } : undefined)
      if (!refusal) {
        setUndoRow(undefined)
        setActionError(undefined)
      }
    }
    return (
      <article
        key={entry.id}
        id={'bank-module-entry-' + entry.id}
        ref={(node) => {
          if (node) items.current.set(entry.id, node)
          else items.current.delete(entry.id)
        }}
        data-bank-entry-id={entry.id}
        aria-labelledby={titleId}
        className={
          'bank-module-entry' +
          (index === active ? ' is-active' : '') +
          (flash?.id === entry.id ? ' is-flash' : '')
        }
      >
        <header>
          <h3 id={titleId}>
            <button
              type="button"
              ref={(node) => {
                if (node) controls.current.set(entry.id, node)
                else controls.current.delete(entry.id)
              }}
              className="bank-module-toggle"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => toggle(entry)}
            >
              {titleIsMath ? <MathText bareMath>{entry.title}</MathText> : <HighlightedText text={entry.title} terms={terms} />}
            </button>
          </h3>
          <div className="bank-module-end">
            <div className="bank-module-badges">
              {entry.pinned && <span className="bank-module-pinned">Pinned</span>}
              {suggested && (
                <span className="bank-status" data-status={entry.status}>
                  Suggested
                </span>
              )}
            </div>
            <div className="bank-module-actions">
              {suggested && onConfirm && (
                <button type="button" className="bank-module-action" onClick={keep}>
                  Keep
                </button>
              )}
              {onPin && !suggested && (
                <button type="button" className="bank-module-action" onClick={pin}>
                  {entry.pinned ? 'Unpin' : 'Pin'}
                </button>
              )}
              {onRemove && (
                <button type="button" className="bank-module-action" onClick={remove}>
                  Remove
                </button>
              )}
            </div>
          </div>
        </header>
        {notice?.id === entry.id && (
          <p className="bank-module-notice" role="alert">
            {notice.message}
          </p>
        )}
        {searching && (
          <p className="bank-module-snippet">
            <HighlightedText text={snippetOf(entry, terms)} terms={terms} />
          </p>
        )}
        {open && (
          <div id={bodyId} className="bank-module-body">
            {formula.annotated ? (
              <>
                <div className="bank-formula">
                  <AnnotatedEquation
                    latex={formula.latex}
                    parts={parts}
                    label={entry.title}
                    showMissing={false}
                    activePart={activeFormulaPart}
                    onActivePart={(part) => markActiveSymbol(entry.id, part)}
                  />
                </div>
                {formulaRest && <MarkdownText bareMath>{formulaRest}</MarkdownText>}
              </>
            ) : (
              <MarkdownText bareMath>{entry.body}</MarkdownText>
            )}
            {formula.annotated ? (
              <ul className="bank-formula-symbols" aria-label="Symbols in this formula">
                {formulaSymbols.map((symbol, i) => {
                  const detail = partDetail(formula.rest, symbol)
                  const detailParts = detail ? splitDetail(detail) : undefined
                  const linked = activeFormulaPart === i
                  return (
                    <li
                      key={i}
                      className={
                        'bank-formula-symbol pigment-' +
                        symbolColor(symbol, i) +
                        (linked ? ' is-active active' : '')
                      }
                      onPointerEnter={() => markActiveSymbol(entry.id, i)}
                      onPointerLeave={() =>
                        setActiveSymbol((current) =>
                          current?.entryId === entry.id && current.part === i ? undefined : current,
                        )
                      }
                    >
                      <span className="symbol-term">
                        <MathText bareMath>{symbol.symbol}</MathText>
                      </span>
                      <span className="visually-hidden">: </span>
                      <span className="symbol-meaning">
                        <MathText bareMath>{symbol.meaning}</MathText>
                        {detailParts && (
                          <small>
                            <span className="symbol-role">
                              <MathText bareMath>{detailParts.role}</MathText>
                            </span>
                            {detailParts.notes.map((note, n) => (
                              <span key={n} className="symbol-note">
                                <MathText bareMath>{note}</MathText>
                              </span>
                            ))}
                          </small>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
            ) : (
              !!entry.symbols?.length &&
              !duplicateSymbols && (
                <ul className="bank-symbols">
                  {entry.symbols.map((symbol, i) => (
                    <li key={i} className={'symbol-card pigment-' + symbolColor(symbol, i)}>
                      <span className="symbol-term">
                        <MathText bareMath>{symbol.symbol}</MathText>
                      </span>
                      <span className="visually-hidden">: </span>
                      <span className="symbol-meaning">
                        <MathText bareMath>{symbol.meaning}</MathText>
                      </span>
                    </li>
                  ))}
                </ul>
              )
            )}
            {entry.appliesWhen && (
              <p className="bank-note">
                <strong>Applies when</strong> <MathText bareMath>{entry.appliesWhen}</MathText>
              </p>
            )}
            {entry.mistake && (
              <p className="bank-note bank-mistake">
                <strong>My note</strong> <MathText bareMath>{entry.mistake}</MathText>
              </p>
            )}
            {entry.topic && (
              <p className="bank-note">
                <strong>Topic</strong> <MathText bareMath>{entry.topic}</MathText>
              </p>
            )}
            <small className="bank-module-source">{entry.source.label}</small>
          </div>
        )}
      </article>
    )
  }

  const activeId = visibleShown[active] ? 'bank-module-entry-' + visibleShown[active]!.id : undefined
  function withUndo(
    group: UndoRow['group'],
    nodes: ReactNode[],
  ): ReactNode[] {
    if (!removedRow || removedRow.group !== group) return nodes
    const next = [...nodes]
    next.splice(Math.min(removedRow.index, next.length), 0, renderUndoRow(removedRow))
    return next
  }

  const extras = !lookupOnly && !activeSitting(sitting)
  if (drilling && drill && extras) {
    return <Suspense fallback={<p role="status">Loading the drill…</p>}>
      <BankDrill {...drill} entries={entries} subject={sitting} close={() => {
        setDrilling(false)
        requestAnimationFrame(() => drillButton.current?.focus())
      }} />
    </Suspense>
  }
  return (
    <section className="bank-module"  aria-label="Bank entries" onKeyDown={escapeOutsideInput}>
      <div className="bank-module-tools">
        <label>
          <Search aria-hidden="true" />
          <input
            ref={input}
            type="search"
            aria-label="Search the bank"
            placeholder="Search titles, bodies, symbols, topics"
            value={query}
            maxLength={300}
            autoComplete="off"
            aria-activedescendant={activeId}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={keyDown}
          />
        </label>
        {query && (
          <button
            type="button"
            className="outline"
            onClick={() => {
              commitQuery('')
              input.current?.focus()
            }}
          >
            Clear
          </button>
        )}
      </div>
      {(extras && (drill || onSheet) || onHistory) && (
        <div className="bank-module-tools">
          {extras && drill && <button type="button" ref={drillButton} disabled={!drillableEntries(entries).length}
            onClick={() => setDrilling(true)}>Start recall drill</button>}
          {extras && onSheet && <button type="button" onClick={onSheet}>Build exam sheet</button>}
          {onHistory && <button type="button" onClick={onHistory}>History</button>}
        </div>
      )}
      {status && <p className="bank-module-status"  role="status">{status}</p>}
      {actionError && <p className="bank-module-notice" role="alert">{actionError}</p>}
      {keptRow && (
        <article
          key={'undo-' + keptRow.entryId + '-' + keptRow.nonce}
          className="bank-module-entry bank-module-undo bank-module-keep-undo"
        >
          {undoLine(keptRow)}
        </article>
      )}
      {!entries.length ? (
        removedRow ? (
          <div className="bank-module-list">{renderUndoRow(removedRow)}</div>
        ) : (
          <div className="bank-module-empty">
            <h2>Nothing in your bank yet</h2>
            <p>Add a formula or table from a Beat with Add to bank. It will appear here, and you can search it by name or by words inside it.</p>
          </div>
        )
      ) : !ordered.length ? (
        <>
          {removedRow && <div className="bank-module-list">{renderUndoRow(removedRow)}</div>}
          <div className="bank-module-empty">
            <h2>No entries match “{appliedQuery.trim()}”</h2>
            <p>Try fewer words, a different spelling, or a symbol from the body. Nothing was sent to the teacher.</p>
            <button
              type="button"
              className="outline"
              onClick={() => {
                commitQuery('')
                input.current?.focus()
              }}
            >
              Clear search
            </button>
          </div>
        </>
      ) : (
        <>
          {(!!suggestedEntries.length || removedRow?.group === 'suggested') && (
            <section className="bank-module-suggested" aria-label="Suggested — keep or remove">
              <h2>Suggested — keep or remove</h2>
              <p className="bank-module-suggested-note">
                Suggested by your teacher or an import. They are not used to check your answers until you keep them.
              </p>
              <div className="bank-module-list">
                {withUndo(
                  'suggested',
                  suggestedEntries.map((entry) => renderEntry(entry, visibleShown.indexOf(entry))),
                )}
              </div>
            </section>
          )}
          {(!!workingEntries.length || removedRow?.group === 'working') && (
            <section className="bank-module-working" aria-label="Pinned">
              <h2>Pinned</h2>
              <p className="bank-module-suggested-note">Entries you pinned to keep at the top.</p>
              <div className="bank-module-list">
                {withUndo(
                  'working',
                  workingEntries.map((entry) => renderEntry(entry, visibleShown.indexOf(entry))),
                )}
              </div>
            </section>
          )}
          {(!!keptEntries.length || removedRow?.group === 'kept') && (
            <div className="bank-module-list">
              {withUndo(
                'kept',
                keptEntries.map((entry) => renderEntry(entry, visibleShown.indexOf(entry))),
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
