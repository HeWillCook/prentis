import { describe, expect, it } from 'vitest'
import { beat, blankWork, type BankEntry, type BeatWork, type EvidenceRecord, type Subject } from '../contracts'
import { changeMain } from './guidance'
import { ensureWorkspace, openModule, updateModuleWork } from './workspace'
import { localEntry, newSubject } from './studio'
import { isBeatMidway, sameTodayInputs, today } from './today'
import { reviewCountLabel, todayLeadLabel } from './todayLabels'

// Today as the app derives it: the path, the review queue, the overview's date and the
// watch-for drafts, read from one subject. Every fixture is invented.

const todayDay = '2026-12-14'
const now = 1_000_000
const yesterday = '2026-12-13'
const dayOf = () => yesterday
// Synthetic local-day stamps: no wall clock in a portable app test.
const dayStamps = [
  [1000, '2026-12-11'],
  [2000, '2026-12-12'],
  [3000, '2026-12-13'],
  [4000, '2026-12-14'],
] as const
const noon = (day: string) => dayStamps.find(([, stamp]) => stamp === day)![0]
const utcDay = (at: number) => dayStamps.find(([start]) => at >= start && at < start + 1000)?.[1] ?? yesterday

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
    {
      id: 'reflect',
      label: 'Explain your check',
      blocks: [{ kind: 'note', text: 'Check the residual against the plot.' }],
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

function twoBeats(workA: BeatWork, workB: BeatWork): Subject {
  const toolA = { ...beatTool, title: 'Linear models A' }
  const toolB = { ...beatTool, title: 'Linear models B' }
  const changed = changeMain(pathSubject(), {
    entries: [
      { ...localEntry(toolA), topicId: 'first-order', work: { ...blankWork, beat: workA } },
      { ...localEntry(toolB), topicId: 'logistic', work: { ...blankWork, beat: workB } },
    ],
    current: 1,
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
      ...withBeat({ stage: 0, inputs: { '0:0': '1' }, touchedAt: now }),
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

  it('counts a Beat as mid-way only after real work in it', () => {
    const leadOf = (work: BeatWork) =>
      today({ ...withBeat({ touchedAt: now, ...work }), bank: [entry()] }, now, todayDay, dayOf).lead.kind
    // Just opened, or only passively read at the first stage: not mid-way yet.
    expect(leadOf({ stage: 0 })).toBe('reviews')
    expect(leadOf({ stage: 0, explained: { '0:0': 2 } })).toBe('reviews')
    expect(leadOf({ stage: 0, walkthroughOpen: { '0:0': 0 } })).toBe('reviews')
    // Reaching a later stage counts even without a stored `reached` stamp, and reading forward counts.
    expect(leadOf({ stage: 1 })).toBe('continue')
    expect(leadOf({ stage: 0, reached: 1 })).toBe('continue')
    // Any answer, input, hint or miss counts.
    expect(leadOf({ stage: 0, inputs: { '0:0': '1' } })).toBe('continue')
    expect(leadOf({ stage: 0, hints: { '0:0': 1 } })).toBe('continue')
    expect(leadOf({ stage: 0, misses: { '0:0': { count: 1 } } })).toBe('continue')
    // A finished Beat is never mid-way.
    expect(leadOf({ stage: 0, completed: { '0:0': 'clean' } })).toBe('reviews')
  })

  it('leads with the Beat the learner was just in after another Beat was created', () => {
    const first = noon('2026-12-13')
    const second = noon('2026-12-14')
    const worked = second + 500
    // A was started first, then B arrived and tucked A away; both are mid-way.
    const initial = twoBeats(
      { stage: 0, inputs: { '0:0': '1' }, touchedAt: first },
      { stage: 0, inputs: { '0:0': '2' }, touchedAt: second },
    )
    expect(today(initial, worked, todayDay, utcDay).lead).toMatchObject({
      kind: 'continue',
      title: 'Logistic growth',
    })
    // The learner reopens A and works in it.
    const modA = initial.workspace!.modules.find((mod) => mod.topicId === 'first-order')!
    const opened = openModule(initial, modA.id)
    const liveA = opened.workspace!.modules.find((mod) => mod.id === modA.id)!
    if (liveA.kind !== 'activity') throw new Error('expected an activity')
    const again = updateModuleWork(opened, modA.id, {
      ...liveA.work,
      beat: { stage: 0, inputs: { '0:0': '1' }, touchedAt: worked },
    })
    expect(today(again, worked, todayDay, utcDay).lead).toMatchObject({
      kind: 'continue',
      title: 'First-order linear',
      moduleId: modA.id,
    })
  })

  it('picks the most recently touched unfinished Beat when none is focused', () => {
    const older = noon('2026-12-13')
    const newer = noon('2026-12-14')
    const base = twoBeats(
      { stage: 0, inputs: { '0:0': '1' }, touchedAt: newer },
      { stage: 0, inputs: { '0:0': '2' }, touchedAt: older },
    )
    const { focused: _focused, ...workspace } = base.workspace!
    const closed = {
      ...base,
      workspace: { ...workspace, modules: workspace.modules.map((mod) => ({ ...mod, open: false })) },
    }
    expect(today(closed, newer, todayDay, utcDay).lead).toMatchObject({
      kind: 'continue',
      title: 'First-order linear',
    })
    // Work without a timestamp sorts oldest; ties fall back to module order deterministically.
    const missing = twoBeats(
      { stage: 0, inputs: { '0:0': '1' } },
      { stage: 0, inputs: { '0:0': '2' }, touchedAt: older },
    )
    const { focused: _focused2, ...missingWs } = missing.workspace!
    const missingClosed = {
      ...missing,
      workspace: { ...missingWs, modules: missingWs.modules.map((mod) => ({ ...mod, open: false })) },
    }
    expect(today(missingClosed, newer, todayDay, utcDay).lead).toMatchObject({
      kind: 'continue',
      title: 'Logistic growth',
    })
    const tied = twoBeats(
      { stage: 0, inputs: { '0:0': '1' } },
      { stage: 0, inputs: { '0:0': '2' } },
    )
    const { focused: _focused3, ...tiedWs } = tied.workspace!
    const tiedClosed = {
      ...tied,
      workspace: { ...tiedWs, modules: tiedWs.modules.map((mod) => ({ ...mod, open: false })) },
    }
    expect(today(tiedClosed, newer, todayDay, utcDay).lead).toMatchObject({
      kind: 'continue',
      title: 'Logistic growth',
    })
  })

  it('drops a Beat untouched for more than 2 local days below due review, still offering Resume', () => {
    const stale = {
      ...withBeat({ stage: 0, inputs: { '0:0': '1' }, touchedAt: noon('2026-12-11') }),
      bank: [entry()],
    }
    const plan = today(stale, noon('2026-12-14'), todayDay, utcDay)
    expect(plan.lead).toMatchObject({ kind: 'reviews' })
    expect(plan.due?.dueToday).toBe(1)
    expect(plan.returns).toContainEqual(
      expect.objectContaining({
        moduleId: stale.workspace!.modules[0]!.id,
        title: 'First-order linear',
        reason: 'You were part-way through this Beat.',
        leftDay: '2026-12-11',
      }),
    )
  })

  it('keeps a Beat touched within the last 2 local days leading over due review', () => {
    const fresh = {
      ...withBeat({ stage: 0, inputs: { '0:0': '1' }, touchedAt: noon('2026-12-12') }),
      bank: [entry()],
    }
    expect(today(fresh, noon('2026-12-14'), todayDay, utcDay).lead.kind).toBe('continue')
  })

  it('never counts a practice or detour Beat copy', () => {
    const base = withBeat({ stage: 0, inputs: { '0:0': '1' }, touchedAt: noon('2026-12-14') })
    const ws = base.workspace!
    const variants = [
      ws.modules.map((mod) => (mod.kind === 'activity' ? { ...mod, role: 'detour' as const } : mod)),
      ws.modules.map((mod) => (mod.kind === 'activity' ? { ...mod, role: 'saved-detour' as const } : mod)),
      ws.modules.map((mod) => (mod.kind === 'activity' ? { ...mod, savedId: 'sv1' } : mod)),
    ]
    for (const modules of variants) {
      const plan = today(
        { ...base, workspace: { ...ws, modules }, bank: [entry()] },
        noon('2026-12-14'),
        todayDay,
        utcDay,
      )
      expect(plan.lead.kind).toBe('reviews')
    }
  })

  it('finds a mid-way Beat on a legacy subject with no stored workspace', () => {
    const { workspace: _workspace, ...legacy } = withBeat({
      stage: 0,
      inputs: { '0:0': '1' },
      touchedAt: noon('2026-12-14'),
    })
    const plan = today({ ...legacy, bank: [entry()] }, noon('2026-12-14'), todayDay, utcDay)
    expect(plan.lead).toMatchObject({ kind: 'continue', title: 'First-order linear' })
  })

  it('treats legacy Beat work without touchedAt as stale when due review waits, otherwise lets it lead', () => {
    const legacy = withBeat({ stage: 0, inputs: { '0:0': '1' } })
    const withDue = today({ ...legacy, bank: [entry()] }, now, todayDay, dayOf)
    expect(withDue.lead.kind).toBe('reviews')
    expect(withDue.returns).toContainEqual(
      expect.objectContaining({
        moduleId: legacy.workspace!.modules[0]!.id,
        title: 'First-order linear',
        reason: 'You were part-way through this Beat.',
      }),
    )
    expect(withDue.returns.find((item) => item.id.startsWith('beat:'))).not.toHaveProperty('returnBy')
    expect(withDue.returns.find((item) => item.id.startsWith('beat:'))).not.toHaveProperty('leftDay')
    expect(today(legacy, now, todayDay, dayOf).lead).toMatchObject({ kind: 'continue', title: 'First-order linear' })
  })

  it('uses local calendar days near midnight for the 2-local-day stale rule', () => {
    // The day callback is the learner's own local-day boundary, so the boundary itself is
    // what decides stale: here a moment before midnight and a moment after midnight are on
    // different local days even though almost no wall time passed, while a long gap that
    // never crosses past 2 local days stays fresh.
    const boundary = (at: number) => (at < 1_500 ? '2026-12-11' : at < 200_000_000 ? '2026-12-14' : '2026-12-13')
    const staleNow = 2_000
    const stale = {
      ...withBeat({ stage: 0, inputs: { '0:0': '1' }, touchedAt: 999 }),
      bank: [entry()],
    }
    const stalePlan = today(stale, staleNow, boundary(staleNow), boundary)
    expect(stalePlan.lead.kind).toBe('reviews')
    expect(stalePlan.returns).toContainEqual(expect.objectContaining({ leftDay: '2026-12-11' }))
    const freshNow = 250_000_000
    const fresh = {
      ...withBeat({ stage: 0, inputs: { '0:0': '1' }, touchedAt: 999 }),
      bank: [entry()],
    }
    expect(today(fresh, freshNow, boundary(freshNow), boundary).lead.kind).toBe('continue')
  })

  it('isBeatMidway counts every real work field and only partial completed work', () => {
    const tool = beat.parse({
      kind: 'beat',
      version: 1,
      title: 'Two checks',
      archetype: 'synthesis',
      stages: [
        {
          id: 'solve',
          label: 'Solve',
          blocks: [
            { kind: 'checkpoint', id: 'cp1', prompt: 'Find residual 1.', answerExpr: '1', why: 'Subtract.' },
            { kind: 'checkpoint', id: 'cp2', prompt: 'Find residual 2.', answerExpr: '2', why: 'Subtract.' },
          ],
        },
      ],
    })
    const cases: BeatWork[] = [
      { stage: 0, classifications: { '0:0': { item: 'cat' } } },
      { stage: 0, predictions: { '0:0': 'cat' } },
      { stage: 0, spotted: { '0:0': 1 } },
      { stage: 0, milestoneRevealed: { '0:0': true } },
      { stage: 0, variantIndex: { '0:0': 1 } },
      { stage: 0, completed: { '0:0': 'clean' } },
    ]
    for (const work of cases) expect(isBeatMidway(tool, work)).toBe(true)
    expect(isBeatMidway(tool, { stage: 0 })).toBe(false)
    expect(isBeatMidway(tool, { stage: 0, completed: { '0:0': 'clean', '0:1': 'assisted' } })).toBe(false)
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
    expect(todayLeadLabel(step)).toBe('Start: First-order linear')
    const midWay = today(
      { ...withBeat({ stage: 0, inputs: { '0:0': '1' }, touchedAt: noon('2026-12-14') }), bank: [entry()] },
      noon('2026-12-14'),
      todayDay,
      utcDay,
    )
    expect(todayLeadLabel(midWay)).toBe('Continue: First-order linear')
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
