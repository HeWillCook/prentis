import { useEffect, useMemo, useRef } from 'react'
import type { BankResult } from '../app'
import type { Page } from './SubjectViews'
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
import type { Subject } from '../contracts'
import { localClock } from './clock'
import type { BankActions } from './BankView'
import type { BankModuleHighlight, BankModuleRequest } from './BankModule'
import { bankRuntime } from './bankRuntime'
import type { BankUndoInfo } from './bankRuntime'

export type BankUndoKind = 'add' | 'keep' | 'remove' | 'pin' | 'edit'
export type BankState = BankActions & {
  info: (entryId: string) => BankUndoInfo | undefined
  openBank: (entryId?: string) => void
  say: (text: string) => void
}
type Saved = {
  label: string
  undo: (live: Subject) => Subject
  refusal?: (live: Subject) => string | undefined
}
type Room = {
  data: Subject
  edit: (next: Subject) => void
  go: (page: Page) => void
  showTiles: (ids: (string | undefined)[]) => void
  setTileArrivals: (update: (previous: string[]) => string[]) => void
  showHistory: (show: boolean) => void
  record: (next: Subject, change: Saved) => () => string | undefined
  pushChip: (item: { label: string }) => void
  say: (text: string) => void
  noteOrigin: (live: Subject) => void
  setRequest: (value: BankModuleRequest | undefined) => void
  setHighlight: (value: BankModuleHighlight | undefined) => void
  reveal: () => void
}

const stale = 'That bank change is no longer the latest for this entry, so it cannot be undone.'

/**
 * The bank's saved-change state lives in this lazy chunk, not in the room's first bundle:
 * one token per entry, so an inline Undo always names the exact operation it announced.
 * The room keeps the navigation half of `BankActions` and delegates these methods here.
 */
export function BankStateBridge({ room }: { room: Room }) {
  const latest = useRef(room)
  latest.current = room
  const sequence = useRef(0)
  const undoNonce = useRef(0)
  const bankNonce = useRef(0)
  const undone = useRef<{ token: string; nonce: number } | undefined>(undefined)
  const operations = useRef(
    new Map<string, { token: number; kind: BankUndoKind; run: () => string | undefined; at: number }>(),
  )

  const state = useMemo<BankState>(() => {
    const info = (entryId: string) => {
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
        refusal = (live) => {
          const prior = change.refusal?.(live)
          if (prior) return prior
          return operations.current.get(entryId)?.token === token ? undefined : stale
        }
        undo = (live) => {
          operations.current.delete(entryId)
          undone.current = { token: String(token), nonce: ++undoNonce.current }
          return originalUndo(live)
        }
      }
      const run = latest.current.record(result.data, { label: change.label, undo, refusal })
      if (entryId && token) operations.current.set(entryId, { token, kind, run, at: Date.now() })
      return undefined
    }
    return {
      get entries() {
        return latest.current.data.bank ?? []
      },
      say: (text) => latest.current.say(text),
      get undone() {
        return undone.current
      },
      moduleExists: (id) => ensureWorkspace(latest.current.data).modules.some((module) => module.id === id),
      uploadExists: (id) => latest.current.data.sources.some((source) => source.id === id),
      openUpload: (uploadId, page = 1) => {
        const live = latest.current
        const source = live.data.sources.find((item) => item.id === uploadId)
        if (!source) return
        const opened = openDocumentSource(live.data, source, page, Date.now())
        live.edit(opened.data)
        live.setTileArrivals((previous) => [...previous, opened.moduleId])
        live.showTiles([opened.moduleId])
        live.go('Learn')
      },
      openModule: (moduleId) => {
        const live = latest.current
        if (!ensureWorkspace(live.data).modules.some((module) => module.id === moduleId)) return
        live.edit(openModule(live.data, moduleId))
        live.go('Learn')
        live.showHistory(false)
      },
      confirm: (id) => save(confirmBankEntry(latest.current.data, id, localClock()), id, 'keep'),
      edit: (id, patch) => save(editBankEntry(latest.current.data, id, patch, localClock()), id, 'edit'),
      remove: (id) => save(removeBankEntry(latest.current.data, id), id, 'remove'),
      pin: (id, pinned) => save(pinBankEntry(latest.current.data, id, pinned), id, 'pin'),
      undoToken: (id) => info(id)?.token,
      undo: (token) => {
        for (const operation of operations.current.values()) {
          if (String(operation.token) === token) return operation.run()
        }
        return stale
      },
      drill: (id, outcome) => {
        const result = recordDrillOutcome(latest.current.data, id, outcome, localClock())
        if (result.data !== latest.current.data) latest.current.edit(result.data)
      },
      finishDrill: (count) => {
        if (count) latest.current.pushChip(drilledChange(count))
      },
      openBank: (entryId) => {
        const live = latest.current
        if (entryId && !(live.data.bank ?? []).some((item) => item.id === entryId)) return
        live.noteOrigin(live.data)
        const opened = openBankModule(live.data, Date.now())
        live.edit(opened.data)
        live.showTiles([opened.moduleId])
        if (entryId) {
          live.setHighlight({ entryId, nonce: ++bankNonce.current, focus: true, read: true })
        } else {
          live.setRequest({ query: '', nonce: ++bankNonce.current })
          live.setHighlight(undefined)
        }
        live.go('Learn')
        live.reveal()
        live.showHistory(false)
      },
      info,
    }
  }, [])

  useEffect(() => {
    bankRuntime.current = state
  }, [state])

  return null
}
