import type { Subject } from '../contracts'

// A saved change names itself for assistive technology, carries an Undo that changes
// only what that one change made, and says why Undo refuses when the record moved on.
// It lives here rather than in memory so modules that memory imports can name it too.
export const changedAgain = 'This changed again since. Undo the newer change first.'

// Every logged change records the item it touched and the value it left there. Undo is
// allowed only while that item still holds that result, so an older Undo can never
// overwrite newer work on the same item.
export type ChangeItem = { key: string; after: unknown }

export function changeItemValue(data: Subject, key: string): unknown {
  if (key === 'overview') return data.overview
  if (key === 'struggles') return data.struggles
  if (key === 'packs') return data.packs
  if (key === 'access') return data.access
  if (key === 'path') return { journey: data.journey, topics: data.topics, goal: data.goal }
  if (key.startsWith('module:')) {
    const id = key.slice('module:'.length)
    return data.workspace?.modules.find((module) => module.id === id)
  }
  return undefined
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a === undefined || b === undefined) return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

export function changedSince(item: ChangeItem, data: Subject) {
  return sameValue(changeItemValue(data, item.key), item.after) ? undefined : changedAgain
}

export function guardedUndo(
  key: string,
  after: unknown,
  undo: (data: Subject) => Subject,
): { item: ChangeItem; refusal: (data: Subject) => typeof changedAgain | undefined; undo: (data: Subject) => Subject } {
  const item: ChangeItem = { key, after }
  const refusal = (data: Subject) => changedSince(item, data)
  return {
    item,
    refusal,
    undo: (data: Subject) => (refusal(data) ? data : undo(data)),
  }
}

export type SavedChange = {
  kind: 'overview' | 'struggle' | 'park' | 'path' | 'profile' | 'module' | 'dispute' | 'packs' | 'contract' | 'bank' | 'drill' | 'sheet' | 'access' | 'review'
  label: string
  undo?: (data: Subject) => Subject
  // Undo does nothing when the record has moved on since. This says why, in the same words a
  // refused change uses, so the learner is told instead of left guessing.
  refusal?: (data: Subject) => Refusal | undefined
  // The item this change touched and the value it left there, for the generic stale-Undo guard.
  item?: ChangeItem
}
// A refused change says why, so the learner can be told instead of left guessing.
export type KeyDisputeRefusal =
  | 'That task is already in dispute.'
  | 'That dispute is already settled.'
  | 'Only a changed key from the teacher corrects a dispute.'
  | 'No room for another dispute while open ones are kept.'
export type ContractRefusal =
  | 'That class contract is full. Remove a convention before adding another.'
  | 'The class contract changed since. Check it and try again.'
  | 'Only you can replace the class contract. A teacher proposes one convention at a time.'
  | 'Exam rules cannot change during a sitting. Finish or abandon the sitting first.'
export type BankRefusal =
  | 'That bank entry changed since, so this can no longer be undone.'
  | 'That bank entry is no longer in the bank, so this cannot be undone.'
  | 'The bank is full, so that entry cannot be put back.'
  | 'That bank change is no longer the latest for this entry, so it cannot be undone.'
export type SheetRefusal =
  | 'Your sheet changed since, so this can no longer be undone.'
export type Refusal = KeyDisputeRefusal | ContractRefusal | BankRefusal | SheetRefusal | typeof changedAgain
