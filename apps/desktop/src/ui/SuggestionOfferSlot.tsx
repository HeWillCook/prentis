import type { Entry } from '../contracts'
import type { BankEntry } from '../contracts'
import { BankSuggestionOffer } from './BankSuggestionOffer'
import type { SuggestionOffer } from './useBankState'

/**
 * The inline offer for one reply. Its dismissal state and Bank actions are owned by the
 * visible StudyRoom and arrive as plain props, so switching views never resets them and
 * two mounted rooms never share them.
 */
export function SuggestionOfferSlot({
  offer,
  entry,
  say,
  bank,
  dismissed,
  undoInfo,
  keep,
  undo,
  dismiss,
  reveal,
  revealMore,
}: {
  offer?: SuggestionOffer
  entry: Entry
  say: (text: string) => void
  bank: readonly BankEntry[]
  dismissed: ReadonlySet<string>
  undoInfo: (entryId: string) => { token: string; kind: string; at: number } | undefined
  keep: (entryId: string) => string | undefined
  undo?: (token: string) => string | undefined
  dismiss: (entryId: string) => void
  reveal: (entryId: string) => void
  revealMore: () => void
}) {
  if (!offer || offer.reply !== entry) return null
  return (
    <BankSuggestionOffer
      rows={offer.rows}
      bank={bank}
      dismissed={dismissed}
      undoInfo={undoInfo}
      keep={keep}
      undo={undo}
      dismiss={dismiss}
      say={say}
      reveal={reveal}
      revealMore={revealMore}
    />
  )
}
