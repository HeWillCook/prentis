import type { Subject } from '../contracts'

// A saved change names itself for assistive technology, carries an Undo that changes
// only what that one change made, and says why Undo refuses when the record moved on.
// It lives here rather than in memory so modules that memory imports can name it too.
export type SavedChange = {
  kind: 'overview' | 'struggle' | 'park' | 'path' | 'profile' | 'module' | 'dispute' | 'packs' | 'contract' | 'bank' | 'drill' | 'sheet' | 'access' | 'review'
  label: string
  undo?: (data: Subject) => Subject
  // Undo does nothing when the record has moved on since. This says why, in the same words a
  // refused change uses, so the learner is told instead of left guessing.
  refusal?: (data: Subject) => Refusal | undefined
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
export type BankRefusal =
  | 'That bank entry changed since, so this can no longer be undone.'
  | 'That bank entry is no longer in the bank, so this cannot be undone.'
  | 'The bank is full, so that entry cannot be put back.'
  | 'That bank change is no longer the latest for this entry, so it cannot be undone.'
export type SheetRefusal =
  | 'Your sheet changed since, so this can no longer be undone.'
export type Refusal = KeyDisputeRefusal | ContractRefusal | BankRefusal | SheetRefusal
