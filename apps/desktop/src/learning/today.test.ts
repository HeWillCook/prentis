import { describe, expect, it } from 'vitest'
import { rankToday, todayReturnLimit, type TodayInput, type TodayLevel, type TodayStep } from './today'

// The ranking reads one learner's own day. Every fixture here is invented.

const steps: TodayStep[] = [
  { id: 'first-order', topic: 'First-order linear', task: 'Solve a first-order linear equation', minutes: 12 },
  { id: 'logistic', topic: 'Logistic growth', task: 'Model logistic growth', minutes: 15 },
  { id: 'repeated', topic: 'Repeated roots', task: 'Solve a repeated-root equation', minutes: 12 },
]

const noDue = { dueToday: 0, backlog: 0, estimateMinutes: 0, ceiling: 12 }
const sevenDue = { dueToday: 7, backlog: 7, estimateMinutes: 5, ceiling: 12 }
const heldBack = { dueToday: 12, backlog: 30, estimateMinutes: 8, ceiling: 12 }

function levels(over: Record<string, TodayLevel> = {}): Map<string, TodayLevel> {
  return new Map(steps.map((step) => [step.id, over[step.id] ?? 'not checked']))
}

function input(over: Partial<TodayInput> = {}): TodayInput {
  return {
    steps,
    next: 'first-order',
    levels: levels(),
    parked: [],
    due: noDue,
    ...over,
  }
}

const today = '2026-12-14'

describe('the Today ranking', () => {
  it('leads with due reviews when something is due', () => {
    const plan = rankToday(input({ due: sevenDue, levels: levels({ 'first-order': 'independent' }) }), today)
    expect(plan.lead).toMatchObject({ kind: 'reviews', minutes: 5 })
    expect(plan.lead.kind === 'reviews' && plan.lead.reason).toMatch(/due today/i)
    expect(plan.due).toEqual(sevenDue)
    expect(plan.returns).toEqual([])
  })

  it('leads with an unchecked topic when an exam is three days away, and keeps reviews as the second line', () => {
    const plan = rankToday(
      input({ due: sevenDue, exam: { day: '2026-12-17', label: 'Midterm' } }),
      today,
    )
    expect(plan.lead).toMatchObject({
      kind: 'step',
      stepId: 'first-order',
      title: 'First-order linear',
      minutes: 12,
      exam: true,
      reason: 'Not checked · midterm in 3 days',
    })
    // Reviews are still counted, so the card can offer Start reviews beneath the lead.
    expect(plan.due).toEqual(sevenDue)
  })

  it('names an exam that is today without inventing a day count', () => {
    const plan = rankToday(input({ exam: { day: today, label: 'Midterm' } }), today)
    expect(plan.lead.kind === 'step' && plan.lead.reason).toBe('Not checked · midterm is today')
  })

  it('leaves the queue leading when the exam is four days away', () => {
    const plan = rankToday(input({ due: sevenDue, exam: { day: '2026-12-18', label: 'Midterm' } }), today)
    expect(plan.lead.kind).toBe('reviews')
  })

  it('keeps the exam reason on the next unchecked step when nothing is due', () => {
    const plan = rankToday(input({ exam: { day: '2026-12-19', label: 'Midterm' } }), today)
    expect(plan.lead).toMatchObject({
      kind: 'step',
      stepId: 'first-order',
      minutes: 12,
      reason: 'Not checked · midterm in 5 days',
    })
    expect(plan.lead.kind === 'step' && plan.lead.exam).toBeUndefined()
    expect(plan.due).toBeUndefined()
  })

  it('follows the path’s own next step rather than jumping to a later unchecked one', () => {
    const plan = rankToday(
      input({ next: 'logistic', levels: levels({ 'first-order': 'independent' }) }),
      today,
    )
    expect(plan.lead).toMatchObject({ kind: 'step', stepId: 'logistic' })
  })

  it('resumes a parked step whose return day has passed', () => {
    const plan = rankToday(
      input({
        levels: levels({ 'first-order': 'independent', logistic: 'parked' }),
        parked: [{ id: 'p1', step: 1, topicId: 'logistic', reason: 'Stuck on the growth constant.', returnBy: '2026-12-12' }],
      }),
      today,
    )
    expect(plan.lead).toMatchObject({
      kind: 'resume',
      parkId: 'p1',
      stepId: 'logistic',
      title: 'Logistic growth',
      returnBy: '2026-12-12',
      minutes: 15,
    })
    expect(plan.lead.kind === 'resume' && plan.lead.reason).toBe('Its return day has passed.')
    expect(plan.returns.map((item) => item.id)).toEqual(['p1'])
  })

  it('does not resume a park whose return day is today or later', () => {
    const plan = rankToday(
      input({
        parked: [
          { id: 'today', step: 1, reason: 'Back today.', returnBy: today },
          { id: 'later', step: 2, reason: 'Back later.', returnBy: '2026-12-20' },
        ],
      }),
      today,
    )
    expect(plan.lead).toMatchObject({ kind: 'step', stepId: 'first-order' })
    expect(plan.returns).toEqual([])
  })

  it('lists at most three returns, soonest first, and never a future one', () => {
    const parked = [
      { id: 'c', step: 0, topicId: 'first-order', reason: 'C.', returnBy: '2026-12-10' },
      { id: 'a', step: 1, topicId: 'logistic', reason: 'A.', returnBy: '2026-12-08' },
      { id: 'future', step: 2, topicId: 'repeated', reason: 'F.', returnBy: '2026-12-15' },
      { id: 'b', step: 2, topicId: 'repeated', reason: 'B.', returnBy: '2026-12-09' },
      { id: 'd', step: 0, topicId: 'first-order', reason: 'D.', returnBy: '2026-12-11' },
    ]
    const plan = rankToday(input({ parked }), today)
    expect(todayReturnLimit).toBe(3)
    expect(plan.returns.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(plan.returns.map((item) => item.title)).toEqual(['Logistic growth', 'Repeated roots', 'First-order linear'])
    expect(plan.lead).toMatchObject({ kind: 'resume', parkId: 'a' })
  })

  it('falls back to Ask when nothing local applies', () => {
    const plan = rankToday(
      input({ levels: levels({ 'first-order': 'independent', logistic: 'independent', repeated: 'independent' }) }),
      today,
    )
    expect(plan.lead).toEqual({ kind: 'ask', reason: 'Nothing is due and nothing is waiting.' })
    expect(plan.due).toBeUndefined()
    expect(plan.returns).toEqual([])
  })

  it('omits an estimate it does not know rather than inventing one', () => {
    // A park with no matching path step has no minutes, and Ask never has any.
    const resumed = rankToday(
      input({ parked: [{ id: 'p1', step: 7, reason: 'An old step.', returnBy: '2026-12-12' }], due: noDue }),
      today,
    )
    expect(resumed.lead.kind).toBe('resume')
    expect('minutes' in resumed.lead).toBe(false)
    expect(resumed.returns[0]!.title).toBe('Step 8')
    const ask = rankToday(input({ levels: levels({ 'first-order': 'independent', logistic: 'independent', repeated: 'independent' }) }), today)
    expect(ask.lead.kind).toBe('ask')
    expect('minutes' in ask.lead).toBe(false)
  })

  it('never writes to what it is handed', () => {
    const before = JSON.stringify(input({ due: sevenDue }))
    const given = input({ due: sevenDue })
    const copy = JSON.stringify(given)
    rankToday(given, today)
    expect(JSON.stringify(given)).toBe(copy)
    expect(before).toBe(copy)
  })

  it('reads a backlog held back by the ceiling without hiding it', () => {
    const plan = rankToday(input({ due: heldBack }), today)
    expect(plan.lead.kind).toBe('reviews')
    expect(plan.due).toEqual(heldBack)
  })
})
