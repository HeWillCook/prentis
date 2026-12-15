import type { Entry } from '../contracts'
import type { BankActions } from './BankView'

/** What one teacher reply offers, attached to the reply object itself rather than an index. */
export type SuggestionOffer = {
  reply: Entry
  rows: { id: string; title: string }[]
}
export type BankUndoInfo = { token: string; kind: string; at: number }
/** The Bank actions, filled by the lazy bridge before any learner can use them. */
export type BankRuntime = BankActions & {
  info: (entryId: string) => BankUndoInfo | undefined
  openBank: (entryId?: string) => void
  say: (text: string) => void
}
export const bankRuntime: { current?: BankRuntime } = {}

/** The room passes this stable object; every action reaches the lazy bridge when called. */
export const bank = new Proxy({} as BankActions, {
  get(_target, key) {
    const value = (bankRuntime.current as any)?.[key as string]
    // `entries` is a fact with an empty default; actions are called through the lazy bridge.
    return key === 'entries' ? value ?? [] : typeof value === 'function' ? (...args: unknown[]) => value(...args) : value
  },
})
