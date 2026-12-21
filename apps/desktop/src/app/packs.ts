import { packId, type PackId, type Subject } from '../contracts'
import type { Clock, SavedChange } from './memory'
import { guardedUndo } from './change'

// Every pack, in the order the checklist shows them. The ids are fixed by the contract;
// this list only stops a stored list from carrying an id twice or out of order.
export const packOrder: readonly PackId[] = packId.options

function normalise(chosen: readonly PackId[]): PackId[] {
  const wanted = new Set(chosen)
  return packOrder.filter((id) => wanted.has(id))
}

function samePacks(a: readonly PackId[] | undefined, b: readonly PackId[] | undefined) {
  if (a === undefined || b === undefined) return a === b
  return a.length === b.length && a.every((id, i) => id === b[i])
}

// Choosing packs is a learner act, like parking a step. `undefined` means the subject never
// chose, so the teacher gets every tool; an empty list is a real choice of core only.
// No timestamp is stored, so the clock only keeps the shape every learner act already has.
export function setPacks(
  data: Subject,
  packs: readonly PackId[] | undefined,
  _clock: Clock,
): { data: Subject; saved?: SavedChange } {
  const next = packs === undefined ? undefined : normalise(packs)
  if (samePacks(next, data.packs)) return { data }
  const guarded = guardedUndo('packs', next, (live) => ({ ...live, packs: data.packs }))
  return {
    data: { ...data, packs: next },
    saved: {
      kind: 'packs',
      label: next === undefined ? 'Packs: every tool' : next.length ? 'Packs chosen' : 'Packs: core only',
      // Callers merge the result, so an absent choice is restored as an explicit undefined.
      ...guarded,
    },
  }
}
