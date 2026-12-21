import { expect, test } from 'vitest'
import {
  bankLookupItems,
  beatBlockHelp,
  lookupCountsAsHelp,
  newSubject,
  noteHelp,
  outsideSitting,
  recordBeatEvidence,
  searchBank,
  usableBankEntries,
} from '../src/app'
import { bankEntry, type BankEntry, type EvidenceRecord, type Subject } from '../src/contracts'
import { helpKinds, rollupEvidence, stepProgress } from '../src/learning'

function entry(over: Partial<BankEntry> & Pick<BankEntry, 'id' | 'title' | 'body'>): BankEntry {
  return bankEntry.parse({
    kind: 'formula',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  })
}

const titleMatch = entry({ id: 'b-mse', title: 'MSE', body: 'MSE = SSE / (n - p)' })
const bodyMatch = entry({ id: 'b-residual', title: 'Residual', body: 'The residual feeds the MSE.' })
const awaitingCheck = entry({
  id: 'b-rule',
  title: 'MSE rule of thumb',
  body: 'MSE usually lands under 5.',
  status: 'unverified',
})

test('the lookup lists only confirmed entries, in the bank’s own ranking', () => {
  const bank = [awaitingCheck, bodyMatch, titleMatch]
  const items = bankLookupItems(bank, 'MSE', outsideSitting).entries
  expect(items.map((item) => item.id)).toEqual(['b-mse', 'b-residual'])
  expect(items.map((item) => item.id)).toEqual(
    searchBank(usableBankEntries(bank), 'MSE', { subject: outsideSitting }).map((match) => match.entry.id),
  )
  expect(bankLookupItems(bank, '', outsideSitting).entries.map((item) => item.id)).toEqual(['b-residual', 'b-mse'])
})

test('a lookup is help unless the exam’s sheet provides the entry', () => {
  expect(lookupCountsAsHelp(titleMatch)).toBe(true)
  expect(lookupCountsAsHelp(titleMatch, [titleMatch.id])).toBe(false)
})

const help = (reference: boolean): EvidenceRecord['help'] => ({
  hint: 0,
  walkthrough: false,
  visual: false,
  reference,
  revealed: false,
})

function record(at: number, reference: boolean): EvidenceRecord {
  return {
    id: 'r' + at,
    thread: 'first',
    at,
    day: '2026-12-13',
    topicId: 'mse',
    board: 0,
    step: 0,
    task: '0123456789abcdef',
    result: 'match',
    keyed: true,
    help: help(reference),
  }
}

test('a reference is a help kind: it blocks independence in levels and rollups alike', () => {
  expect(helpKinds(help(true))).toBe(1)
  expect(helpKinds(help(false))).toBe(0)
  const assisted = [record(1000, true)]
  const unaided = [record(1000, false)]
  expect(stepProgress(assisted, 1000).get('mse')?.level).toBe('with help')
  expect(stepProgress(unaided, 1000).get('mse')?.level).toBe('independent')
  expect(rollupEvidence(assisted, 1000).topics['mse']?.level).toBe('with help')
  expect(rollupEvidence(unaided, 1000).topics['mse']?.level).toBe('independent')
})

test('a lookup stays on the block that read it and is spent by that attempt', () => {
  const at = { thread: 'first', board: 0, step: 0 }
  const clock = (id: string) => ({ now: 1000, day: '2026-12-14', id: () => id })
  let data: Subject = noteHelp(newSubject('s1', 'Statistics'), at, 'reference', { block: '0:0' })
  const scored = (from: Subject, block: string, taskKey: string, id: string) =>
    recordBeatEvidence(
      from,
      at,
      {
        taskKey,
        result: 'match',
        keyed: true,
        help: beatBlockHelp({ stage: 0 }, block),
        beatComplete: false,
        block,
      },
      clock(id),
    )
  data = scored(data, '0:0', 'first task', 'ev-1')
  expect(data.evidence?.at(-1)?.help.reference).toBe(true)
  // The attempt spent the lookup: a later checkpoint in the same Beat stays independent.
  expect(data.pendingHelp?.reference).toBeUndefined()
  expect(data.pendingHelp?.block).toBeUndefined()
  data = scored(data, '0:1', 'second task', 'ev-2')
  expect(data.evidence?.at(-1)?.help.reference ?? false).toBe(false)
  expect(stepProgress(data.evidence!, 1000).get('')?.level).toBe('independent')
})
