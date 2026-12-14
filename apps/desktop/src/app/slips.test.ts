import { expect, test } from 'vitest'
import type { EvidenceRecord, Subject } from '../contracts'
import { newSubject } from './studio'
import { applyStruggles } from './memory'
import { keepSlipDraft, neverSuggestSlip, notNowSlipDraft, slipDraftFor, slipLedgerOf, watchForFull } from './slips'

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
const clock = { now: 100, day: '2026-12-03', id: () => 'saved-1' }

function record(patch: Partial<EvidenceRecord>): EvidenceRecord {
  return {
    id: 'e0',
    thread: 'first',
    at: 0,
    day: '2026-12-01',
    topicId: 'slope',
    board: 0,
    step: 0,
    task: '0000000000000001',
    result: 'mismatch',
    keyed: true,
    help: none,
    slip: 'sign',
    ...patch,
  }
}

function subject(evidence: EvidenceRecord[]): Subject {
  return { ...newSubject('s1', 'Statistics'), evidence }
}

function repeated(slip: EvidenceRecord['slip'], days: string[]) {
  return days.map((day, index) =>
    record({ id: 'e' + index, at: index + 1, day, slip, task: '000000000000000' + (index + 1) }),
  )
}

test('a draft appears after three slips and keeping it takes the normal watch-for path', () => {
  const data = subject(repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03']))
  const draft = slipDraftFor(data)!
  expect(draft.slip).toBe('sign')
  expect(slipLedgerOf(data).totals[0]).toMatchObject({ slip: 'sign', count: 3 })

  const kept = keepSlipDraft(data, draft, clock)
  expect(kept.saved?.kind).toBe('struggle')
  expect(kept.saved?.label).toBe('Saved to watch for')
  const note = kept.data.struggles?.find((struggle) => struggle.status === 'active')!
  expect(note.text).toBe(draft.text)
  expect(note.evidence).toEqual(['e0', 'e1', 'e2'])
  // The proposal became a note, so it is not offered again.
  expect(slipDraftFor(kept.data)).toBeUndefined()
  // Undo takes the note away again.
  expect(kept.saved?.undo?.(kept.data).struggles ?? []).toHaveLength(0)
})

test('"Not now" hides the draft until a new slip of that class', () => {
  const data = subject(repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03']))
  const hidden = notNowSlipDraft(data, slipDraftFor(data)!)
  // The dismissal remembers the attempt the learner had seen, not only how many.
  expect(hidden.slipDismissals).toEqual([{ slip: 'sign', until: 'new-slip', count: 3, last: { id: 'e2', at: 3 } }])
  expect(slipDraftFor(hidden)).toBeUndefined()
  const later = {
    ...hidden,
    evidence: [...hidden.evidence!, record({ id: 'e3', at: 4, day: '2026-12-04', task: '0000000000000004' })],
  }
  expect(slipDraftFor(later)?.count).toBe(4)
})

test('a dispute that lowers the count does not bring back a dismissed draft', () => {
  const data = subject(repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03']))
  const hidden = notNowSlipDraft(data, slipDraftFor(data)!)
  const later = {
    ...hidden,
    evidence: [...hidden.evidence!, record({ id: 'e3', at: 4, day: '2026-12-04', task: '0000000000000004' })],
  }
  expect(slipDraftFor(later)).toBeDefined()
  // They dispute the middle slip after answering the draft: the count falls back to three,
  // which the old count rule read as "nothing new". The fourth slip is later, so it stays.
  const disputed: Subject = {
    ...later,
    keyDisputes: [{ id: 'd1', task: '0000000000000002', at: 9, day: '2026-12-04' }],
  }
  expect(slipDraftFor(disputed)).toBeDefined()
  // Disputing the slip they had already seen, with nothing newer, keeps the draft hidden.
  const seenDisputed: Subject = {
    ...hidden,
    keyDisputes: [{ id: 'd2', task: '0000000000000003', at: 9, day: '2026-12-04' }],
  }
  expect(slipDraftFor(seenDisputed)).toBeUndefined()
})

test('"Don\'t suggest this again" keeps the class out, even after another slip', () => {
  const data = subject(repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03']))
  const hidden = neverSuggestSlip(data, slipDraftFor(data)!)
  const later = { ...hidden, evidence: [...hidden.evidence!, ...repeated('sign', ['2026-12-04'])] }
  expect(slipDraftFor(later)).toBeUndefined()
})

test('a disputed task does not contribute slips, so no draft is proposed', () => {
  const evidence = repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03'])
  const data: Subject = {
    ...subject(evidence),
    keyDisputes: [{ id: 'd1', task: evidence[2]!.task, at: 4, day: '2026-12-03' }],
  }
  expect(slipDraftFor(data)).toBeUndefined()
  expect(slipLedgerOf(data).totals[0]?.count).toBe(2)
})

test('only one draft is offered at a time', () => {
  const data = subject([
    ...repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03']),
    ...repeated('unit', ['2026-12-01', '2026-12-02', '2026-12-03']).map((item, index) => ({
      ...item,
      id: 'u' + index,
      task: '000000000000001' + (index + 1),
      at: item.at + 0.5,
    })),
  ])
  // The most recent class is the one offered; the other waits for a later session.
  expect(slipDraftFor(data)?.slip).toBe('unit')
})

test('a full Watch for refuses the note and says why', () => {
  const data = subject(repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03']))
  const full: Subject = {
    ...data,
    struggles: Array.from({ length: 12 }, (_, i) => ({
      id: 'n' + i,
      text: 'Watch for: note ' + i,
      evidence: ['e0'],
      status: 'active' as const,
    })),
  }
  const draft = slipDraftFor(full)
  // The twelfth note holds every slot, so the draft cannot be kept and the room is told.
  expect(draft?.slip).toBe('sign')
  const result = keepSlipDraft(full, slipDraftFor(data)!, clock)
  expect(result.reason).toBe(watchForFull)
  expect(result.saved).toBeUndefined()
  expect(result.data).toBe(full)
  // One slot free again and the same draft goes through.
  const room: Subject = { ...full, struggles: full.struggles!.slice(1).map((note) => ({ ...note })) }
  expect(keepSlipDraft(room, slipDraftFor(data)!, clock).saved?.label).toBe('Saved to watch for')
})

test('the watch-for note copy follows the existing path, with no teacher request', () => {
  const data = subject(repeated('sign', ['2026-12-01', '2026-12-02', '2026-12-03']))
  const kept = keepSlipDraft(data, slipDraftFor(data)!, clock)
  // A note kept from a draft is the same app-owned change a teacher-proposed note makes.
  expect(kept.data.struggles?.[0]?.id).toBe('saved-1')
  expect(applyStruggles(kept.data, {}, clock).data).toBe(kept.data)
})
