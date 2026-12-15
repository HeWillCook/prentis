import { useEffect, useState } from 'react'
import type { Entry } from '../contracts'
import { BankSuggestionOffer } from './BankSuggestionOffer'
import { bankRuntime, type SuggestionOffer } from './bankRuntime'

const dismissedByOffer = new WeakMap<object, ReadonlySet<string>>()

/**
 * The inline offer for one reply. The Bank's actions and dismissal state live in lazy
 * chunks, so the room's first bundle only names the reply; switching views remounts this
 * slot and the offer still remembers which rows were put off.
 */
export function SuggestionOfferSlot({
  offer,
  entry,
  say,
}: {
  offer?: SuggestionOffer
  entry: Entry
  say: (text: string) => void
}) {
  const key = offer?.rows
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(
    () => (key ? dismissedByOffer.get(key) ?? new Set() : new Set()),
  )
  useEffect(() => {
    if (!key) return
    setDismissed(dismissedByOffer.get(key) ?? new Set())
  }, [key])
  const runtime = bankRuntime.current
  if (!offer || offer.reply !== entry || !runtime) return null
  const dismiss = (entryId: string) => {
    const next = new Set(dismissed).add(entryId)
    dismissedByOffer.set(offer.rows, next)
    setDismissed(next)
  }
  return (
    <BankSuggestionOffer
      rows={offer.rows}
      bank={runtime.entries}
      dismissed={dismissed}
      undoInfo={runtime.info}
      keep={runtime.confirm}
      undo={runtime.undo}
      dismiss={dismiss}
      say={say}
      reveal={runtime.openBank}
      revealMore={() => runtime.openBank()}
    />
  )
}
