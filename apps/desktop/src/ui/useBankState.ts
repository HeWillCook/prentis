import { useEffect, useRef, useState } from 'react'
import type { Entry, Subject } from '../contracts'
import {
  confirmBankEntry,
  drilledChange,
  editBankEntry,
  ensureWorkspace,
  openBankModule,
  openDocumentSource,
  openModule,
  pinBankEntry,
  recordDrillOutcome,
  removeBankEntry,
} from '../app'
import type { BankResult, Refusal } from '../app'
import { localClock } from './clock'
import type { BankActions } from './BankView'
import type { BankModuleHighlight, BankModuleRequest } from './BankModule'
import type { Page } from './SubjectViews'

/** What one teacher reply offers, attached to the reply object itself rather than an index. */
export type SuggestionOffer = {
  reply: Entry
  rows: { id: string; title: string }[]
}
export type BankUndoInfo = { token: string; kind: string; at: number }
export type BankUndoKind = 'add' | 'keep' | 'remove' | 'pin' | 'edit'

export type BankState = BankActions & {
  info: (entryId: string) => BankUndoInfo | undefined
  openBank: (entryId?: string) => void
  openBankSearch: (query: string) => void
  revealEntry: (entryId: string, options?: { focus?: boolean; read?: boolean }) => void
  say: (text: string) => void
  highlight?: BankModuleHighlight
  request?: BankModuleRequest
  onRevealHandled: (nonce: number) => void
  clearReveal: () => void
  offerDismissed: (rows: object) => ReadonlySet<string>
  dismissOffer: (rows: object, entryId: string) => void
}

type Saved = {
  historyLabel?: string
  label: string
  undo: (live: Subject) => Subject
  refusal?: (live: Subject) => Refusal | undefined
}

type Room = {
  data: Subject
  /** The room's journal subject, read synchronously after an edit in the same handler. */
  live: () => Subject
  edit: (next: Subject) => void
  go: (page: Page) => void
  showTiles: (ids: (string | undefined)[]) => void
  setTileArrivals: (update: (previous: string[]) => string[]) => void
  showHistory: (show: boolean) => void
  record: (next: Subject, change: Saved) => () => string | undefined
  pushChip: (item: { label: string }) => void
  say: (text: string) => void
  noteOrigin: (live: Subject) => void
  reveal: () => void
}

type Operation = {
  token: number
  kind: BankUndoKind
  run: () => string | undefined
  at: number
  expiresAt: number
}

type Reveal =
  | { kind: 'entry'; entryId: string; nonce: number; focus?: boolean; read?: boolean }
  | { kind: 'search'; query: string; nonce: number; focus?: boolean }

/** The inline Undo window, matching the Bank row and the teacher-offer row. */
export const bankUndoMs = 10_000
/** Hard cap so a burst of changes can never grow the Undo map without bound. */
export const maxBankUndoOperations = 200
const stale = 'That bank change is no longer the latest for this entry, so it cannot be undone.'

/**
 * The Bank's saved-change state lives in the visible room, not in a module global or a lazy
 * bridge: one token per entry, one nonce for every reveal, and per-subject callbacks, so two
 * mounted rooms can never reach each other's data through a shared current.
 */
export function useBankState(room: Room): BankState {
  const latest = useRef(room)
  latest.current = room
  const sequence = useRef(0)
  // History lasts for this visit. Only the inline button has a ten-second deadline.
  const historyTokens = useRef(new Map<string, number>())
  const undoNonce = useRef(0)
  const revealNonce = useRef(0)
  const operations = useRef(new Map<string, Operation>())
  const pruneTimer = useRef<number | undefined>(undefined)
  const dismissedByOffer = useRef(new WeakMap<object, ReadonlySet<string>>())
  const noDismissed = useRef<ReadonlySet<string>>(new Set()).current
  const [undone, setUndone] = useState<{ token: string; nonce: number }>()
  const [bankReveal, setBankReveal] = useState<Reveal>()
  const [offerVersion, setOfferVersion] = useState(0)
  void offerVersion

  function prune(live: Subject = latest.current.live()) {
    const now = Date.now()
    const entries = live.bank ?? []
    for (const [entryId, operation] of operations.current) {
      if (now >= operation.expiresAt) {
        operations.current.delete(entryId)
        continue
      }
      const present = entries.some((entry) => entry.id === entryId)
      // A removal's undo is needed while the entry is absent and is deleted when it runs;
      // every other change is stale as soon as its entry is gone from the bank.
      if (operation.kind !== 'remove' && !present) operations.current.delete(entryId)
    }
    while (operations.current.size > maxBankUndoOperations) {
      let oldestId: string | undefined
      let oldest = Infinity
      for (const [entryId, operation] of operations.current) {
        if (operation.at < oldest) {
          oldest = operation.at
          oldestId = entryId
        }
      }
      if (!oldestId) break
      operations.current.delete(oldestId)
    }
  }

  function schedulePrune() {
    if (pruneTimer.current !== undefined) window.clearTimeout(pruneTimer.current)
    pruneTimer.current = undefined
    let next = Infinity
    for (const operation of operations.current.values()) next = Math.min(next, operation.expiresAt)
    if (!Number.isFinite(next)) return
    pruneTimer.current = window.setTimeout(() => {
      prune()
      schedulePrune()
    }, Math.max(0, next - Date.now()))
  }

  useEffect(() => {
    prune()
    schedulePrune()
  }, [room.data.bank])

  useEffect(
    () => () => {
      if (pruneTimer.current !== undefined) window.clearTimeout(pruneTimer.current)
    },
    [],
  )

  const info = (entryId: string): BankUndoInfo | undefined => {
    prune()
    const operation = operations.current.get(entryId)
    return operation
      ? { token: String(operation.token), kind: operation.kind, at: operation.at }
      : undefined
  }

  const save = (result: BankResult, entryId?: string, kind: BankUndoKind = 'edit') => {
    const change = result.saved
    if (!change?.undo) return result.reason
    const originalUndo = change.undo
    const token = entryId ? ++sequence.current : undefined
    let undo = originalUndo
    let refusal = change.refusal
    if (entryId && token) {
      const id = entryId
      const opToken = token
      refusal = (live) => {
        const prior = change.refusal?.(live)
        if (prior) return prior
        if (kind === 'remove' && live.bank?.some(entry => entry.id === id)) return stale
        return historyTokens.current.get(id) === opToken ? undefined : stale
      }
      undo = (live) => {
        historyTokens.current.delete(id)
        operations.current.delete(id)
        setUndone({ token: String(opToken), nonce: ++undoNonce.current })
        return originalUndo(live)
      }
    }
    const title = entryId && (result.data.bank?.find(e => e.id === entryId) ??
      latest.current.live().bank?.find(e => e.id === entryId))?.title
    const run = latest.current.record(result.data, {
      label: change.label, historyLabel: title ? change.label + ' · ' + title : change.label, undo, refusal,
    })
    if (entryId && token) {
      historyTokens.current.set(entryId, token)
      const now = Date.now()
      operations.current.set(entryId, {
        token,
        kind,
        run,
        at: now,
        expiresAt: now + bankUndoMs,
      })
      prune()
      schedulePrune()
    }
    return undefined
  }

  const highlight: BankModuleHighlight | undefined =
    bankReveal?.kind === 'entry'
      ? {
          entryId: bankReveal.entryId,
          nonce: bankReveal.nonce,
          ...(bankReveal.focus !== undefined ? { focus: bankReveal.focus } : {}),
          ...(bankReveal.read !== undefined ? { read: bankReveal.read } : {}),
        }
      : undefined
  const request: BankModuleRequest | undefined =
    bankReveal?.kind === 'search'
      ? {
          query: bankReveal.query,
          nonce: bankReveal.nonce,
          ...(bankReveal.focus !== undefined ? { focus: bankReveal.focus } : {}),
        }
      : undefined

  function openBank(entryId?: string) {
    const live = latest.current.live()
    if (entryId && !(live.bank ?? []).some((item) => item.id === entryId)) return
    latest.current.noteOrigin(live)
    const opened = openBankModule(live, Date.now())
    if (opened.reason || !opened.moduleId) {
      latest.current.say(opened.reason ?? 'Your bank could not open.')
      return
    }
    latest.current.edit(opened.data)
    latest.current.showTiles([opened.moduleId])
    const nonce = ++revealNonce.current
    if (entryId) setBankReveal({ kind: 'entry', entryId, nonce, focus: true, read: true })
    else setBankReveal({ kind: 'search', query: '', nonce, focus: true })
    latest.current.go('Learn')
    latest.current.reveal()
    latest.current.showHistory(false)
  }

  function openBankSearch(query: string) {
    const live = latest.current.live()
    latest.current.noteOrigin(live)
    const opened = openBankModule(live, Date.now())
    if (opened.reason || !opened.moduleId) {
      latest.current.say(opened.reason ?? 'Your bank could not open.')
      return
    }
    latest.current.edit(opened.data)
    latest.current.showTiles([opened.moduleId])
    latest.current.setTileArrivals((previous) => [...previous, opened.moduleId])
    const nonce = ++revealNonce.current
    setBankReveal({ kind: 'search', query, nonce, focus: true })
    latest.current.go('Learn')
    latest.current.reveal()
    latest.current.showHistory(false)
  }

  function revealEntry(entryId: string, options: { focus?: boolean; read?: boolean } = {}) {
    if (!(latest.current.live().bank ?? []).some((item) => item.id === entryId)) return
    setBankReveal({
      kind: 'entry',
      entryId,
      nonce: ++revealNonce.current,
      focus: options.focus ?? false,
      read: options.read ?? false,
    })
  }

  const state: BankState = {
    entries: room.data.bank ?? [],
    moduleExists: (id) => ensureWorkspace(latest.current.live()).modules.some((module) => module.id === id),
    uploadExists: (id) => latest.current.live().sources.some((source) => source.id === id),
    openUpload: (uploadId, page = 1) => {
      const live = latest.current
      const current = live.live()
      const source = current.sources.find((item) => item.id === uploadId)
      if (!source) return
      const opened = openDocumentSource(current, source, page, Date.now())
      live.edit(opened.data)
      live.setTileArrivals((previous) => [...previous, opened.moduleId])
      live.showTiles([opened.moduleId])
      live.go('Learn')
    },
    openModule: (moduleId) => {
      const live = latest.current
      const current = live.live()
      if (!ensureWorkspace(current).modules.some((module) => module.id === moduleId)) return
      live.edit(openModule(current, moduleId))
      live.go('Learn')
      live.showHistory(false)
    },
    confirm: (id) => save(confirmBankEntry(latest.current.live(), id, localClock()), id, 'keep'),
    edit: (id, patch) => save(editBankEntry(latest.current.live(), id, patch, localClock()), id, 'edit'),
    remove: (id) => save(removeBankEntry(latest.current.live(), id), id, 'remove'),
    pin: (id, pinned) => save(pinBankEntry(latest.current.live(), id, pinned), id, 'pin'),
    undoToken: (id) => info(id)?.token,
    undo: (token) => {
      prune()
      for (const operation of operations.current.values()) {
        if (String(operation.token) === token) return operation.run()
      }
      return stale
    },
    drill: (id, outcome) => {
      const current = latest.current.live()
      const result = recordDrillOutcome(current, id, outcome, localClock())
      if (result.reason) {
        latest.current.say(result.reason)
        return
      }
      if (result.data !== current) latest.current.edit(result.data)
    },
    finishDrill: (count) => {
      if (count) latest.current.pushChip(drilledChange(count))
    },
    say: (text) => latest.current.say(text),
    info,
    openBank,
    openBankSearch,
    revealEntry,
    highlight,
    request,
    onRevealHandled: (nonce) =>
      setBankReveal((current) => (current?.nonce === nonce ? undefined : current)),
    clearReveal: () => setBankReveal(undefined),
    offerDismissed: (rows) => dismissedByOffer.current.get(rows) ?? noDismissed,
    dismissOffer: (rows, entryId) => {
      const current = dismissedByOffer.current.get(rows) ?? new Set<string>()
      dismissedByOffer.current.set(rows, new Set(current).add(entryId))
      setOfferVersion((version) => version + 1)
    },
    get undone() {
      return undone
    },
  }
  return state
}
