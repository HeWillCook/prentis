import { expect, test } from 'vitest'
import type { EvidenceRecord, KeyDispute } from '../contracts'
import { effectiveEvidence } from './disputes'

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

function record(patch: Partial<EvidenceRecord>): EvidenceRecord {
  return {
    id: 'e0',
    thread: 't',
    at: 0,
    day: '2026-12-01',
    topicId: 'sampling',
    board: 1,
    step: 0,
    task: '0000000000000001',
    result: 'match',
    keyed: true,
    help: none,
    ...patch,
  }
}
function dispute(patch: Partial<KeyDispute>): KeyDispute {
  return { id: 'd0', task: '0000000000000001', at: 5, day: '2026-12-02', ...patch }
}

test('with no disputes every record comes back, in order', () => {
  const records = [record({ id: 'a', at: 1 }), record({ id: 'b', at: 2, task: '0000000000000002' })]
  expect(effectiveEvidence(records, undefined)).toEqual(records)
  expect(effectiveEvidence(records, [])).toEqual(records)
})

test('an open dispute stops only that task counting, so its level can drop', () => {
  const records = [
    record({ id: 'a', at: 1 }),
    record({ id: 'b', at: 2, task: '0000000000000002' }),
    record({ id: 'c', at: 3 }),
  ]
  expect(effectiveEvidence(records, [dispute({})]).map((r) => r.id)).toEqual(['b'])
  expect(effectiveEvidence(records, [dispute({ resolution: { at: 9, by: 'teacher', outcome: 'key-stands' } })]).map((r) => r.id)).toEqual([
    'a',
    'b',
    'c',
  ])
})

test('a corrected key supersedes records made at or before the correction', () => {
  const records = [record({ id: 'a', at: 1 }), record({ id: 'b', at: 4 }), record({ id: 'c', at: 6 })]
  const corrected = dispute({ resolution: { at: 4, by: 'learner', outcome: 'key-corrected' } })
  expect(effectiveEvidence(records, [corrected]).map((r) => r.id)).toEqual(['c'])
})

test('the latest correction wins, and a fresh open dispute freezes everything again', () => {
  const records = [record({ id: 'a', at: 1 }), record({ id: 'b', at: 6 })]
  const earlier = dispute({ id: 'd1', at: 2, resolution: { at: 3, by: 'learner', outcome: 'key-corrected' } })
  const later = dispute({ id: 'd2', at: 4, resolution: { at: 5, by: 'teacher', outcome: 'key-corrected' } })
  expect(effectiveEvidence(records, [earlier, later]).map((r) => r.id)).toEqual(['b'])
  expect(effectiveEvidence(records, [later, dispute({ id: 'd3', at: 7 })]).map((r) => r.id)).toEqual([])
})

test('disputes on other tasks leave the rest alone', () => {
  const records = [record({ id: 'a', at: 1 }), record({ id: 'b', at: 2, task: '0000000000000002' })]
  expect(effectiveEvidence(records, [dispute({ task: '0000000000000002' })]).map((r) => r.id)).toEqual(['a'])
})
