import { describe, expect, it } from 'vitest'
import { beat, blankWork, type BankEntry, type BeatWork, type EvidenceRecord, type Subject } from '../contracts'
import { changeMain } from './guidance'
import { ensureWorkspace } from './workspace'
import { localEntry, newSubject } from './studio'
import { sameTodayInputs, today } from './today'
import { reviewCountLabel, todayLeadLabel } from './todayLabels'

// Today as the app derives it: the path, the review queue, the overview's date and the
// watch-for drafts, read from one subject. Every fixture is invented.

const todayDay = '2026-12-14'
const now = 1_000_000
const yesterday = '2026-12-13'
const dayOf = () => yesterday

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

function pathSubject(over: Partial<Subject> = {}): Subject {
  return {
    ...newSubject('s1', 'Differential equations'),
    journey: {
      steps: [
        { id: 'first-order', topic: 'First-order linear', task: 'Solve a first-order linear equation', minutes: 12 },
        { id: 'logistic', topic: 'Logistic growth', task: 'Model logistic growth', minutes: 15 },
      ],
      next: 'first-order',
      reason: 'Work through the course in order.',
      accepted: 0,
      archived: [],
    },
    ...over,
  }
}

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

const beatTool = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Linear models',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        { kind: 'checkpoint', id: 'cp1', prompt: 'Find the residual for x = 2.', answerExpr: '1', why: 'Subtract.' },
      ],
    },
  ],
})

function withBeat(work: BeatWork = { stage: 0 }): Subject {
  const changed = changeMain(pathSubject(), {
    entries: [{ ...localEntry(beatTool), topicId: 'first-order', work: { ...blankWork, beat: work } }],
    current: 0,
  })
  return { ...changed, workspace: ensureWorkspace(changed) }
}

function slip(id: string, day: string): EvidenceRecord {
  return {
    id,
    thread: 'first',
    at: 1,
    day,
    topicId: 'first-order',
    board: 0,
    step: 0,
    task: id.padStart(16, '0'),
    result: 'mismatch',
    keyed: true,
    help: none,
    slip: 'sign',
  }
}

describe('today from a subject', () => {
  it('leads with reviews when a confirmed entry is due', () => {
    const plan = today(pathSubject({ bank: [entry()] }), now, todayDay, dayOf)
    expect(plan.lead).toMatchObject({ kind: 'reviews' })
    expect(plan.due).toEqual({ dueToday: 1, backlog: 1, estimateMinutes: 1 })
  })

  it('keeps due reviews leading when the overview exam is three days away', () => {
    const data: Subject = {
      ...pathSubject({ bank: [entry()] }),
      overview: {
        kind: 'exam',
        title: 'Differential equations',
        dates: [{ label: 'Midterm', date: '2026-12-17' }],
        measures: [],
        materials: [],
      },
    }
    const plan = today(data, now, todayDay, dayOf)
    expect(plan.lead).toMatchObject({ kind: 'reviews' })
    expect(plan.due?.dueToday).toBe(1)
  })

  it('says why now from an exam that is further out, without making it the lead', () => {
    const data: Subject = {
      ...pathSubject(),
      overview: {
        kind: 'exam',
        title: 'Differential equations',
        dates: [{ label: 'Midterm', date: '2026-12-19' }],
        measures: [],
        materials: [],
      },
    }
    const plan = today(data, now, todayDay, dayOf)
    expect(plan.lead).toMatchObject({ kind: 'step', reason: 'Not checked · Midterm in 5 days' })
    expect(plan.due).toBeUndefined()
  })

  it('quotes the label the learner wrote when a step explains why now', () => {
    const data: Subject = {
      ...pathSubject(),
      overview: {
        kind: 'exam',
        title: 'MSE 3770',
        dates: [{ label: 'MSE midterm', date: '2026-12-17' }],
        measures: [],
        materials: [],
      },
    }
    const plan = today(data, now, todayDay, dayOf)
    expect(plan.lead).toMatchObject({ kind: 'step', reason: 'Not checked · MSE midterm in 3 days' })
  })

  it('lets a mid-way Beat lead over due reviews', () => {
    const data: Subject = {
      ...withBeat({ stage: 0, inputs: { '0:0': '1' } }),
      bank: [entry()],
    }
    const plan = today(data, now, todayDay, dayOf)
    expect(plan.lead).toMatchObject({
      kind: 'continue',
      title: 'First-order linear',
      task: 'Solve a first-order linear equation',
      minutes: 12,
      reason: 'You were part-way through this Beat.',
    })
    expect(plan.due?.dueToday).toBe(1)
    const moduleId = data.workspace!.modules[0]!.id
    expect(plan.lead.kind === 'continue' && plan.lead.moduleId).toBe(moduleId)
  })

  it('does not treat an untouched or finished Beat as mid-way', () => {
    expect(today({ ...withBeat(), bank: [entry()] }, now, todayDay, dayOf).lead.kind).toBe('reviews')
    const finished = withBeat({ stage: 0, completed: { '0:0': 'clean' } })
    expect(today({ ...finished, bank: [entry()] }, now, todayDay, dayOf).lead.kind).toBe('reviews')
  })

  it('ignores a date that has already passed', () => {
    const data: Subject = {
      ...pathSubject(),
      overview: {
        kind: 'exam',
        title: 'Differential equations',
        dates: [{ label: 'Midterm', date: '2026-12-01' }],
        measures: [],
        materials: [],
      },
    }
    const plan = today(data, now, todayDay, dayOf)
    expect(plan.lead).toMatchObject({ kind: 'step', reason: 'Not checked' })
  })

  it('offers the pending watch-for draft, and nothing when there is none', () => {
    const drafted = pathSubject({ evidence: [slip('1', '2026-12-01'), slip('2', '2026-12-02'), slip('3', '2026-12-03')] })
    const plan = today(drafted, now, todayDay, dayOf)
    expect(plan.lead.kind).toBe('step')
    expect(plan.offer).toMatchObject({ kind: 'watch-for', draft: { slip: 'sign', count: 3 } })
    expect(plan.offer?.draft.text).toContain('Watch for:')

    expect(today(pathSubject(), now, todayDay, dayOf).offer).toBeUndefined()
  })

  it('falls back to Ask on a subject whose path is finished and whose queue is empty', () => {
    const answered: EvidenceRecord[] = ['first-order', 'logistic'].map((topicId, index) => ({
      id: 'done-' + index,
      thread: 'first',
      at: 1 + index,
      day: '2026-12-10',
      topicId,
      board: 0,
      step: 0,
      task: ('done' + index).padStart(16, '0'),
      result: 'match',
      keyed: true,
      help: none,
    }))
    const plan = today(pathSubject({ evidence: answered }), now, todayDay, dayOf)
    expect(plan.lead).toEqual({ kind: 'ask', reason: 'Nothing is due and nothing is waiting.' })
  })
})

describe('when Today may rank again', () => {
  it('ignores the composer’s draft, which every keystroke writes into the journal', () => {
    const before = pathSubject()
    const typed: Subject = {
      ...before,
      threads: before.threads.map((thread) => ({ ...thread, draft: 'I think it is 2x.' })),
    }
    expect(typed).not.toBe(before)
    expect(sameTodayInputs(before, typed)).toBe(true)
    const restored: Subject = {
      ...typed,
      threads: typed.threads.map((thread) => ({ ...thread, nextDraft: 'A stopped message' })),
    }
    expect(sameTodayInputs(before, restored)).toBe(true)
  })

  it('ranks again when a field it reads has changed', () => {
    const before = pathSubject()
    expect(sameTodayInputs(before, { ...before, evidence: [slip('1', '2026-12-01')] })).toBe(false)
    // A deadline is read through the fallback overview, so changing it can change the why-now.
    expect(sameTodayInputs(before, { ...before, deadline: '2026-12-17' })).toBe(false)
    expect(
      sameTodayInputs(before, {
        ...before,
        parked: [{ id: 'p1', thread: 'first', board: 0, step: 0, reason: 'Later', returnBy: '2026-12-20' }],
      }),
    ).toBe(false)
    expect(
      sameTodayInputs(before, {
        ...before,
        overview: { kind: 'exam', title: 'MSE 3770', dates: [], measures: [], materials: [] },
      }),
    ).toBe(false)
    // A new board (a saved tool entry) changes the queue, so it changes what Today reads.
    const board: Subject = {
      ...before,
      threads: before.threads.map((thread) => ({
        ...thread,
        entries: [...thread.entries, { ...thread.entries[0]!, tool: undefined, text: 'hi' }],
      })),
    }
    expect(sameTodayInputs(before, board)).toBe(false)
  })
})

describe('the review line’s words', () => {
  it('names what the ceiling serves and what waits behind it', () => {
    expect(reviewCountLabel({ dueToday: 7, backlog: 7 })).toBe('7 due')
    expect(reviewCountLabel({ dueToday: 12, backlog: 30 })).toBe('12 today · 18 waiting')
  })
})

describe('the lead’s words', () => {
  it('names a verb, the thing and never a bare count', () => {
    const step = today(pathSubject(), now, todayDay, dayOf)
    expect(todayLeadLabel(step)).toBe('Continue: First-order linear')
    const reviews = today(pathSubject({ bank: [entry()] }), now, todayDay, dayOf)
    expect(todayLeadLabel(reviews)).toBe('Review 1 item')
    const many = today(
      { ...pathSubject(), bank: [entry(), entry({ id: 'b2', title: 'Variance' })] },
      now,
      todayDay,
      dayOf,
    )
    expect(todayLeadLabel(many)).toBe('Review 2 items')
    const resumed = today(
      {
        ...pathSubject({
          parked: [{ id: 'p1', thread: 'first', board: 0, step: 0, topicId: 'logistic', reason: 'Stuck.', returnBy: yesterday }],
        }),
        journey: {
          ...pathSubject().journey!,
          next: 'first-order',
        },
      },
      now,
      todayDay,
      dayOf,
    )
    expect(todayLeadLabel(resumed)).toBe('Resume: Logistic growth')
  })
})
