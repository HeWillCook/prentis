import { describe, expect, it } from 'vitest'
import type { PathLevel } from './progress'
import { rankToday, todayReturnLimit, type TodayInput, type TodayStep } from './today'

// The ranking reads one learner's own day. Every fixture here is invented.

const steps: TodayStep[] = [
  { id: 'first-order', topic: 'First-order linear', task: 'Solve a first-order linear equation', minutes: 12 },
  { id: 'logistic', topic: 'Logistic growth', task: 'Model logistic growth', minutes: 15 },
  { id: 'repeated', topic: 'Repeated roots', task: 'Solve a repeated-root equation', minutes: 12 },
]

const noDue = { dueToday: 0, backlog: 0, estimateMinutes: 0 }
const sevenDue = { dueToday: 7, backlog: 7, estimateMinutes: 5 }
const heldBack = { dueToday: 12, backlog: 30, estimateMinutes: 8 }

function levels(over: Record<string, PathLevel> = {}): Map<string, PathLevel> {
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
    expect(plan.lead).toMatchObject({ kind: 'reviews' })
    expect(plan.lead.kind === 'reviews' && plan.lead.reason).toMatch(/due today/i)
    expect(plan.due).toEqual(sevenDue)
    expect(plan.returns).toEqual([])
  })

  it('keeps due reviews leading when an exam is three days away', () => {
    const plan = rankToday(
      input({ due: sevenDue, exam: { day: '2026-12-17', label: 'Midterm' } }),
      today,
    )
    expect(plan.lead).toMatchObject({ kind: 'reviews' })
    // The queue is still counted, so Other options can offer it while the step leads.
    expect(plan.due).toEqual(sevenDue)
  })

  it('lets a just-interrupted Beat lead over due reviews, keeping the queue counted', () => {
    const plan = rankToday(
      input({
        due: sevenDue,
        interrupted: {
          title: 'Prediction intervals',
          task: 'Predict an interval from a fitted model',
          minutes: 10,
          moduleId: 'mod-prediction',
          touchedDay: today,
        },
      }),
      today,
    )
    expect(plan.lead).toEqual({
      kind: 'continue',
      title: 'Prediction intervals',
      task: 'Predict an interval from a fitted model',
      minutes: 10,
      moduleId: 'mod-prediction',
      reason: 'You were part-way through this Beat.',
    })
    expect(plan.due).toEqual(sevenDue)
  })

  it('demotes an interrupted Beat untouched for more than 2 local days below due review', () => {
    const plan = rankToday(
      input({
        due: sevenDue,
        interrupted: {
          title: 'Prediction intervals',
          moduleId: 'mod-prediction',
          touchedDay: '2026-12-11',
        },
      }),
      today,
    )
    expect(plan.lead.kind).toBe('reviews')
    expect(plan.returns).toContainEqual(
      expect.objectContaining({
        moduleId: 'mod-prediction',
        title: 'Prediction intervals',
        reason: 'You were part-way through this Beat.',
        leftDay: '2026-12-11',
      }),
    )
    expect(plan.returns.find((item) => item.id === 'beat:mod-prediction')).not.toHaveProperty('returnBy')
  })

  it('keeps a freshly touched interrupted Beat leading over due review', () => {
    const plan = rankToday(
      input({
        due: sevenDue,
        interrupted: {
          title: 'Prediction intervals',
          moduleId: 'mod-prediction',
          touchedDay: '2026-12-12',
        },
      }),
      today,
    )
    expect(plan.lead).toMatchObject({ kind: 'continue', moduleId: 'mod-prediction' })
  })

  it('treats legacy Beat work with no touched day as stale only when due review waits', () => {
    const due = rankToday(
      input({
        due: sevenDue,
        interrupted: { title: 'Prediction intervals', moduleId: 'mod-prediction' },
      }),
      today,
    )
    expect(due.lead.kind).toBe('reviews')
    expect(due.returns).toContainEqual(
      expect.objectContaining({ moduleId: 'mod-prediction', title: 'Prediction intervals' }),
    )
    const quiet = rankToday(
      input({ interrupted: { title: 'Prediction intervals', moduleId: 'mod-prediction' } }),
      today,
    )
    expect(quiet.lead).toMatchObject({ kind: 'continue', moduleId: 'mod-prediction' })
  })

  it('keeps returned parks in all three slots before a stale Beat, which stays reachable after them', () => {
    const plan = rankToday(
      input({
        due: sevenDue,
        parked: [
          { id: 'p3', step: 2, topicId: 'repeated', reason: 'C.', returnBy: '2026-12-13' },
          { id: 'p1', step: 0, topicId: 'first-order', reason: 'A.', returnBy: '2026-12-12' },
          { id: 'p2', step: 1, topicId: 'logistic', reason: 'B.', returnBy: '2026-12-13' },
        ],
        interrupted: {
          title: 'Prediction intervals',
          moduleId: 'mod-prediction',
          touchedDay: '2026-12-10',
        },
      }),
      today,
    )
    expect(todayReturnLimit).toBe(3)
    expect(plan.returns.map((item) => item.id)).toEqual(['p1', 'p2', 'p3', 'beat:mod-prediction'])
    expect(plan.returns.slice(0, 3).every((item) => item.returnBy !== undefined)).toBe(true)
    expect(plan.returns[3]).toMatchObject({
      moduleId: 'mod-prediction',
      leftDay: '2026-12-10',
    })
    expect(plan.returns[3]).not.toHaveProperty('returnBy')
  })

  it('names an exam that is today without inventing a day count', () => {
    const plan = rankToday(input({ exam: { day: today, label: 'Midterm' } }), today)
    expect(plan.lead.kind === 'step' && plan.lead.reason).toBe('Not checked · Midterm is today')
  })

  it('leaves the queue leading when the exam is four days away', () => {
    const plan = rankToday(input({ due: sevenDue, exam: { day: '2026-12-18', label: 'Midterm' } }), today)
    expect(plan.lead.kind).toBe('reviews')
  })

  it('quotes the learner’s own label instead of folding it into lower case', () => {
    const mse = rankToday(input({ exam: { day: '2026-12-17', label: 'MSE midterm' } }), today)
    expect(mse.lead.kind === 'step' && mse.lead.reason).toBe('Not checked · MSE midterm in 3 days')
    const ap = rankToday(input({ exam: { day: today, label: 'AP exam' } }), today)
    expect(ap.lead.kind).toBe('step')
    expect(ap.lead.kind === 'step' && ap.lead.reason).toBe('Not checked · AP exam is today')
  })

  it('keeps due reviews leading when the near date is a deadline, not an exam', () => {
    for (const label of ['Reading week', 'HW 3 due']) {
      const plan = rankToday(input({ due: sevenDue, exam: { day: '2026-12-15', label } }), today)
      expect(plan.lead.kind).toBe('reviews')
      expect(plan.due).toEqual(sevenDue)
    }
  })

  it('still says why now from a deadline that is not an exam', () => {
    for (const label of ['Reading week', 'HW 3 due']) {
      const plan = rankToday(input({ exam: { day: '2026-12-19', label } }), today)
      expect(plan.lead).toMatchObject({ kind: 'step', reason: `Not checked · ${label} in 5 days` })
    }
  })

  it('promotes a step ahead of a returned park for any assessment label, whatever its other words', () => {
    const parked = [{ id: 'p1', step: 1, topicId: 'logistic', reason: 'Stuck.', returnBy: '2026-12-12' }]
    for (const label of ['Quiz 2', 'Test 1', 'Final exam', 'Chem final']) {
      const plan = rankToday(input({ exam: { day: '2026-12-16', label }, parked }), today)
      expect(plan.lead).toMatchObject({ kind: 'step', reason: `Not checked · ${label} in 2 days` })
    }
    for (const label of ['Reading week', 'HW 3 due']) {
      const plan = rankToday(input({ exam: { day: '2026-12-16', label }, parked }), today)
      expect(plan.lead).toMatchObject({ kind: 'resume', parkId: 'p1' })
    }
  })

  it('keeps the exam reason on the next unchecked step when nothing is due', () => {
    const plan = rankToday(input({ exam: { day: '2026-12-19', label: 'Midterm' } }), today)
    expect(plan.lead).toMatchObject({
      kind: 'step',
      stepId: 'first-order',
      minutes: 12,
      reason: 'Not checked · Midterm in 5 days',
    })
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

  it('resumes a park on the day it names, and waits for one that returns later', () => {
    const plan = rankToday(
      input({
        parked: [
          { id: 'today', step: 1, reason: 'Back today.', returnBy: today },
          { id: 'later', step: 2, reason: 'Back later.', returnBy: '2026-12-20' },
        ],
      }),
      today,
    )
    // The return day is the day the step comes back: the review queue reads the same boundary.
    expect(plan.lead).toMatchObject({ kind: 'resume', parkId: 'today', returnBy: today })
    expect(plan.returns.map((item) => item.id)).toEqual(['today'])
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
