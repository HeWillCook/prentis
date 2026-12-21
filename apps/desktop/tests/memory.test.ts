import { expect, test } from 'vitest'
import {
  acceptProfileText,
  applyOverview,
  applyProfile,
  applyStruggles,
  changeMain,
  checkpoint,
  finishLesson,
  finishTurn,
  guidance,
  learnerBrief,
  lessonContext,
  localEntry,
  mainThread,
  newSubject,
  noteHelp,
  openingOffer,
  overviewOf,
  parseLesson,
  parkStep,
  recordStep,
  stepAt,
  unpark,
  type Clock,
} from '../src/app'
import { activity, learnerProfile, subject, type Share, type Subject } from '../src/contracts'

const evidence = {
  id: 'e1',
  thread: 'first',
  at: 1,
  day: '2026-12-12',
  board: 0,
  step: 1,
  task: '0123456789abcdef',
  result: 'match' as const,
  keyed: true,
  help: { hint: 0, walkthrough: false, visual: false, revealed: false },
}

function withMemory(): Subject {
  return {
    ...newSubject('a', 'ACT prep'),
    evidence: [evidence],
    overview: {
      kind: 'test',
      title: 'ACT',
      dates: [{ label: 'Test day', date: '2027-02-06' }],
      measures: [{ label: 'Math', target: '30', best: '26' }],
      materials: [{ label: 'Practice test', have: true }],
    },
    struggles: [{ id: 's1', text: 'Mixes up slope and intercept', evidence: ['e1'], status: 'active' }],
    parked: [{ id: 'p1', thread: 'first', board: 0, step: 1, reason: 'Quicker points elsewhere', returnBy: '2026-12-15' }],
  }
}

test('old subjects parse unchanged', () => {
  const data = newSubject('a', 'Stats')
  const parsed = subject.parse(data)
  expect(subject.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed)
})

test('new fields validate their bounds', () => {
  expect(subject.safeParse(withMemory()).success).toBe(true)
  const base = withMemory()
  expect(subject.safeParse({ ...base, evidence: [{ ...evidence, task: 'xyz' }] }).success).toBe(false)
  expect(
    subject.safeParse({ ...base, struggles: [{ ...base.struggles![0]!, evidence: [] }] }).success,
  ).toBe(false)
  expect(
    subject.safeParse({ ...base, parked: [{ ...base.parked![0]!, returnBy: 'Tuesday' }] }).success,
  ).toBe(false)
  const note = { id: 'n', text: 'Walk me through first', kind: 'said', updated: 1 }
  const notes = Array.from({ length: 25 }, (_, i) => ({ ...note, id: 'n' + i }))
  expect(learnerProfile.safeParse({ version: 1, notes: notes.slice(0, 24) }).success).toBe(true)
  expect(learnerProfile.safeParse({ version: 1, notes }).success).toBe(false)
})

// A synthetic two-step exercise on a three-step path.
export const twoStep = activity.parse({
  kind: 'steps',
  title: 'Difference of two sample means',
  steps: [
    { ask: 'Find the mean of $D$.', why: 'Subtract the means.', check: { value: 7 } },
    { ask: 'Find the SD of $D$.', why: 'Add the variances.', check: { value: 3.4641, tolerance: 0.002 } },
  ],
})
export function onPath(): Subject {
  const data = changeMain(newSubject('a', 'Stats'), {
    entries: [localEntry(), { ...localEntry(twoStep), topicId: 'sampling' }],
    current: 1,
  })
  return {
    ...data,
    topics: ['Sampling', 'Intervals', 'Testing'],
    journey: {
      steps: [
        { id: 'sampling', topic: 'Sampling', task: 'Means', minutes: 20 },
        { id: 'intervals', topic: 'Intervals', task: 'CIs', minutes: 20 },
        { id: 'testing', topic: 'Testing', task: 'Tests', minutes: 20 },
      ],
      next: 'sampling',
      reason: 'Start with sampling.',
      accepted: 1,
      archived: [],
    },
  }
}
export function clock(now = 1_000, day = '2026-12-12'): Clock {
  let n = 0
  return { now, day, id: () => 'id' + now + '-' + n++ }
}
function atStep(data: Subject, step: number) {
  return { ...stepAt(data)!, step }
}

test('recordStep attaches pending help and clears it on a match', () => {
  let data = onPath()
  const at = atStep(data, 1)
  data = noteHelp(noteHelp(data, at, 'hint'), at, 'hint')
  data = recordStep(data, at, 'mismatch', true, clock())
  expect(data.evidence?.at(-1)?.help.hint).toBe(2)
  expect(data.pendingHelp?.hint).toBe(2)
  data = recordStep(data, at, 'match', true, clock(2_000))
  expect(data.evidence?.at(-1)).toMatchObject({ result: 'match', topicId: 'sampling', help: { hint: 2 } })
  expect(data.pendingHelp).toBeUndefined()
  expect(subject.safeParse(data).success).toBe(true)
})

test('evidence beyond 4000 drops the oldest', () => {
  let data = onPath()
  const at = atStep(data, 0)
  data = { ...data, evidence: Array.from({ length: 4000 }, (_, i) => ({ ...evidence, id: 'old' + i })) }
  data = recordStep(data, at, 'mismatch', true, clock())
  expect(data.evidence).toHaveLength(4000)
  expect(data.evidence?.[0]?.id).toBe('old1')
})

test('a reveal is remembered on the same task', () => {
  let data = onPath()
  const at = atStep(data, 1)
  data = recordStep(data, at, 'revealed', false, clock())
  data = recordStep(data, at, 'match', true, clock(2_000))
  expect(data.evidence?.at(-1)?.help.revealed).toBe(true)
})

test('finishing the board\'s last step advances journey.next past independent and parked steps', () => {
  let data = onPath()
  data = { ...data, parked: [{ id: 'p', thread: 'first', board: 1, step: 0, topicId: 'intervals', reason: 'Later', returnBy: '2026-12-14' }] }
  data = recordStep(data, atStep(data, 0), 'match', true, clock())
  expect(data.journey?.next).toBe('sampling')
  data = recordStep(data, atStep(data, 1), 'match', true, clock(2_000))
  expect(data.journey?.next).toBe('testing')
})

test('overviewOf migrates a deadline-only subject', () => {
  expect(overviewOf(newSubject('a', 'STAT 100', '', '2026-12-17'))).toEqual({
    kind: 'exam',
    title: 'STAT 100',
    dates: [{ label: 'Deadline', date: '2026-12-17' }],
    measures: [],
    materials: [],
  })
  expect(overviewOf(newSubject('a', 'Guitar'))).toBeUndefined()
})

test('applyOverview merges and Undo restores the earlier overview', () => {
  const data = onPath()
  const first = applyOverview(data, { kind: 'exam', dates: [{ label: 'Final', date: '2026-12-17' }] })
  expect(first.data.overview).toMatchObject({ kind: 'exam', title: 'Stats', dates: [{ label: 'Final' }] })
  const second = applyOverview(first.data, { materials: [{ label: 'Practice final', have: true }] })
  expect(second.data.overview?.dates).toHaveLength(1)
  expect(second.saved?.undo?.(second.data).overview).toEqual(first.data.overview)
  // Undo results are merged as patches, so an absent field must come back as an explicit undefined.
  const undone = first.saved!.undo!(first.data)
  expect('overview' in undone && undone.overview === undefined).toBe(true)
  expect({ ...first.data, ...undone }.overview).toBeUndefined()
})

test('a struggle citing an unknown evidence id is dropped; only 12 stay active', () => {
  let data = recordStep(onPath(), atStep(onPath(), 1), 'mismatch', true, clock())
  const known = data.evidence![0]!.id
  const none = applyStruggles(data, { add: [{ text: 'Unknown basis', evidence: ['nope'] }] }, clock())
  expect(none.saved).toBeUndefined()
  for (let i = 0; i < 14; i++)
    data = applyStruggles(data, { add: [{ text: 'Note ' + i, evidence: [known] }] }, clock(i)).data
  expect(data.struggles?.filter((s) => s.status === 'active')).toHaveLength(12)
})

test('parkStep then unpark returns the board', () => {
  let data = onPath()
  const at = atStep(data, 1)
  const parked = parkStep(data, at, { reason: 'Intervals are quicker points', returnBy: '2026-12-15' }, clock())
  expect(parked.data.parked?.[0]).toMatchObject({ id: parked.parkId, topicId: 'sampling', step: 1 })
  expect(parked.data.evidence?.at(-1)?.result).toBe('parked')
  data = changeMain(parked.data, { entries: [...mainThread(parked.data).entries, localEntry()], current: 2 })
  data = unpark(data, parked.parkId)
  expect(data.parked).toEqual([])
  expect(mainThread(data).current).toBe(1)
  expect(mainThread(data).entries[1]?.work.index).toBe(1)
})

test('openingOffer appears the next day after assisted work and not the same day', () => {
  let data = onPath()
  const at = atStep(data, 1)
  data = recordStep(noteHelp(noteHelp(data, at, 'hint'), at, 'hint'), at, 'match', true, clock())
  expect(openingOffer(data, '2026-12-12')).toBeUndefined()
  expect(openingOffer(data, '2026-12-13')?.text).toBe('Last time this took 2 hints. Try one fresh question first?')
  const clean = recordStep(onPath(), at, 'match', true, clock())
  expect(openingOffer(clean, '2026-12-13')).toBeUndefined()
})

test('openingOffer on a board from another topic does not recall a different topic', () => {
  let data = onPath()
  const at = atStep(data, 1)
  data = recordStep(noteHelp(data, at, 'hint'), at, 'match', true, clock())
  const board = mainThread(data).entries[1]!
  data = changeMain(data, { entries: [...mainThread(data).entries, { ...board, topicId: 'intervals' }], current: 2 })
  expect(openingOffer(data, '2026-12-13')).toBeUndefined()
})

const lessonTool = {
  kind: 'steps',
  title: 'Practice',
  steps: [{ ask: 'Find it.', why: 'Because.', check: { value: 12.5 } }],
}

test('valid memory fields survive parsing', () => {
  const reply = parseLesson(
    JSON.stringify({
      text: 'Saved.',
      move: 'park',
      overview: { kind: 'exam', title: 'Final', dates: [{ label: 'Final', date: '2026-12-18' }] },
      struggle: { add: [{ text: 'Mixes up variance and SD', evidence: ['e1'] }] },
      profile: { add: [{ text: 'Likes a worked example first', kind: 'said' }] },
      park: { reason: 'Stuck after three tries', returnBy: '2026-12-14' },
      pathStep: 'Confidence intervals',
      explanation: { kind: 'demonstrate', tool: lessonTool },
    }),
  )
  expect(reply.move).toBe('park')
  expect(reply.overview?.dates?.[0]?.date).toBe('2026-12-18')
  expect(reply.struggle?.add?.[0]?.evidence).toEqual(['e1'])
  expect(reply.profile?.add?.[0]?.kind).toBe('said')
  expect(reply.park?.returnBy).toBe('2026-12-14')
  expect(reply.pathStep).toBe('Confidence intervals')
})

test('an invalid overview date is dropped while text, tool and plan remain', () => {
  const reply = parseLesson(
    JSON.stringify({
      text: 'Here is one.',
      tool: lessonTool,
      plan: { outcome: 'Pass', reason: 'Start here.', next: 1, steps: [{ topic: 'Sampling', task: 'One', minutes: 10 }] },
      overview: { dates: [{ label: 'Final', date: 'next Friday' }] },
      pathStep: 'x'.repeat(97),
    }),
    true,
  )
  expect(reply.text).toBe('Here is one.')
  expect(reply.tool?.kind).toBe('steps')
  expect(reply.plan?.next).toBe(1)
  expect(reply.overview).toBeUndefined()
  expect(reply.pathStep).toBeUndefined()
  expect(reply.visualUnavailable).toBeUndefined()
})

test('move park without a park object becomes no move', () => {
  expect(parseLesson(JSON.stringify({ text: 'Moving on.', move: 'park' })).move).toBeUndefined()
  expect(parseLesson(JSON.stringify({ text: 'Moving on.', move: 'park', park: { reason: '' } })).move).toBeUndefined()
})

function checkShare(data: Subject, extra: Record<string, unknown> = {}): Share {
  const thread = mainThread(data)
  const board = thread.entries[thread.current]!
  const check = checkpoint(board.tool!, board.work, 'exercise')
  return {
    ...lessonContext(data, 1),
    ...check,
    focus: JSON.stringify({ ...JSON.parse(check.focus), ...extra }),
    refs: [],
    id: data.id,
    install: 'local',
    model: 'gemini-4-neon-medium',
    revision: 1,
  }
}
function questionShare(data: Subject): Share {
  return { ...lessonContext(data, 1), refs: [], id: data.id, install: 'local', model: 'gemini-4-neon-medium', revision: 1 }
}
function answered(data: Subject, input: string, index = 0) {
  const thread = mainThread(data)
  return changeMain(data, {
    entries: thread.entries.map((e, i) => (i === thread.current ? { ...e, work: { ...e.work, index, input } } : e)),
  })
}

test('a keyed mismatch checkpoint records mismatch with the hint level pending', () => {
  const typed = answered(onPath(), '4')
  const sent = noteHelp(typed, stepAt(typed)!, 'hint')
  const { data } = finishTurn(sent, sent, { text: 'Not quite.' }, checkShare(sent), clock())
  expect(data.evidence?.at(-1)).toMatchObject({ result: 'mismatch', keyed: true, step: 0, help: { hint: 1 } })
  expect(subject.safeParse(data).success).toBe(true)
})

test('a late checkpoint reply records against the sent step after the learner moved on', () => {
  const sent = answered(onPath(), '4')
  const live = answered(sent, '', 1)
  const { data } = finishTurn(sent, live, { text: 'Not quite.', move: 'retry' }, checkShare(sent), clock())
  expect(data.evidence?.at(-1)).toMatchObject({ result: 'mismatch', step: 0 })
  expect(mainThread(data).entries[1]!.work.index).toBe(1)
})

test('an unkeyed teacher continue is recorded as reviewed, not a local match', () => {
  const sent = answered(onPath(), 'because the means subtract')
  const { data } = finishTurn(sent, sent, { text: 'Yes.', move: 'continue' }, checkShare(sent, { keyMatches: undefined }), clock())
  expect(data.evidence?.at(-1)).toMatchObject({ result: 'continue', keyed: false })
})

test('a hint request notes the hint and records no attempt', () => {
  const sent = onPath()
  const { data } = finishTurn(sent, sent, { text: 'Think about the means.' }, checkShare(sent, { request: 'hint' }), clock())
  expect(data.evidence ?? []).toEqual([])
  expect(data.pendingHelp).toMatchObject({ step: 0, hint: 1 })
  expect(mainThread(data).entries.at(-1)).not.toHaveProperty('checkIn')
})

test('a learning-phase plan applies immediately and Undo restores the journey while keeping the reply entry', () => {
  const sent = onPath()
  const plan = {
    outcome: 'Pass the final',
    reason: 'Intervals score faster.',
    next: 1,
    steps: [
      { topic: 'Intervals', task: 'CIs', minutes: 20 },
      { topic: 'Testing', task: 'Tests', minutes: 20 },
    ],
  }
  const reply = { text: 'Switching to intervals.', tool: twoStep, plan }
  const { data, saved } = finishTurn(sent, sent, reply, questionShare(sent), clock())
  expect(data.journey?.next).toBe('intervals')
  expect(data.topics).toEqual(['Intervals', 'Testing'])
  const path = saved.find((s) => s.kind === 'path')!
  expect(path.label).toBe('Path updated')
  const undone = path.undo!(data)
  expect(undone.journey?.steps).toHaveLength(3)
  expect(undone.journey?.next).toBe('sampling')
  expect(undone.topics).toEqual(sent.topics)
  expect(mainThread(undone).entries).toHaveLength(3)
  expect(guidance(undone).pending).toBe(-1)
})

test('a new exercise naming a path step moves next to it', () => {
  const sent = onPath()
  const { data } = finishTurn(sent, sent, { text: 'Try this.', tool: twoStep, pathStep: 'Testing' }, questionShare(sent), clock())
  expect(data.journey?.next).toBe('testing')
  const unknown = finishTurn(sent, sent, { text: 'Try this.', tool: twoStep, pathStep: 'Nope' }, questionShare(sent), clock())
  expect(unknown.data.journey?.next).toBe('sampling')
})

test('finishing the last step advances journey.next locally with zero teach calls', () => {
  const data = recordStep(onPath(), atStep(onPath(), 1), 'match', true, clock())
  expect(data.journey?.next).toBe('intervals')
})

test('park reply parks the sent step and the entry carries parkId', () => {
  const sent = answered(onPath(), '4')
  const reply = { text: 'Set this aside.', move: 'park' as const, park: { reason: 'Stuck; intervals are quicker points.', returnBy: '2026-12-14' } }
  const { data, saved } = finishTurn(sent, sent, reply, checkShare(sent), clock())
  expect(data.parked).toHaveLength(1)
  expect(data.parked![0]).toMatchObject({ board: 1, step: 0, topicId: 'sampling' })
  expect(mainThread(data).entries.at(-1)!.parkId).toBe(data.parked![0]!.id)
  expect(data.evidence?.at(-1)?.result).toBe('parked')
  expect(data.journey?.next).toBe('intervals')
  expect(saved.find((s) => s.kind === 'park')?.label).toBe('Come back to: Sampling')
  expect(subject.safeParse(data).success).toBe(true)
})

test('a calibration-phase plan still waits for Start', () => {
  const sent = { ...onPath(), journey: undefined, calibrating: true as const }
  const plan = { outcome: 'Pass', reason: 'Start here.', next: 1, steps: [{ topic: 'Sampling', task: 'Means', minutes: 20 }] }
  const { data, saved } = finishTurn(sent, sent, { text: 'Plan.', tool: twoStep, plan }, questionShare(sent), clock())
  expect(data.journey).toBeUndefined()
  expect(guidance(data).pending).toBe(mainThread(data).entries.length - 1)
  expect(saved).toEqual([])
})

test('memory fields are not copied into the conversation entry', () => {
  const sent = onPath()
  const reply = { text: 'Noted.', overview: { title: 'STAT final' }, profile: { add: [{ text: 'Likes examples first', kind: 'said' as const }] } }
  const { data, saved, profile } = finishTurn(sent, sent, reply, questionShare(sent), clock())
  const entry = mainThread(data).entries.at(-1)!
  expect(entry).not.toHaveProperty('overview')
  expect(entry).not.toHaveProperty('profile')
  expect(data.overview?.title).toBe('STAT final')
  expect(saved.map((s) => s.kind)).toEqual(['overview'])
  expect(profile?.add).toHaveLength(1)
  expect(subject.safeParse(data).success).toBe(true)
})

const day = 86_400_000
function miss(data: Subject, step: number, c: Clock) {
  return recordStep(data, atStep(data, step), 'mismatch', true, c)
}

test('brief lists path levels, watch-for with evidence ids, come-back and days left', () => {
  let data = onPath()
  data = applyOverview(data, { kind: 'exam', title: 'Final', dates: [{ label: 'Final', date: '2026-12-18' }, { label: 'Old quiz', date: '2026-12-01' }] }).data
  const early = clock(1_000, '2026-12-11')
  data = miss(data, 0, early)
  const later = clock(2_000, '2026-12-11')
  data = recordStep(data, atStep(data, 0), 'match', true, later)
  data = recordStep(data, atStep(data, 1), 'match', true, later)
  const cited = data.evidence![0]!.id
  data = applyStruggles(data, { add: [{ text: 'Mixes up SD and variance', topicId: 'sampling', evidence: [cited] }] }, early).data
  data = parkStep(data, atStep(data, 0), { reason: 'Later', returnBy: '2026-12-14' }, early).data
  const brief = JSON.parse(learnerBrief(data, { version: 1, notes: [{ id: 'p1', text: 'Likes examples first', kind: 'said', updated: 1 }] }, 2 * day, '2026-12-12', 'lesson'))
  expect(brief.today).toBe('2026-12-12')
  expect(brief.overview.dates).toEqual([{ label: 'Final', date: '2026-12-18', daysLeft: 6 }, { label: 'Old quiz', date: '2026-12-01' }])
  expect(brief.path).toEqual([
    { id: 'sampling', topic: 'Sampling', level: 'independent', parked: true },
    { id: 'intervals', topic: 'Intervals', level: 'not checked' },
    { id: 'testing', topic: 'Testing', level: 'not checked' },
  ])
  expect(brief.at).toEqual({ topicId: 'sampling', title: twoStep.title, step: 1 })
  expect(brief.watchFor).toEqual([{ id: expect.any(String), text: 'Mixes up SD and variance', evidence: [cited], maybeResolved: true }])
  expect(brief.comeBack).toEqual([{ id: expect.any(String), topic: 'Sampling', reason: 'Later', returnBy: '2026-12-14' }])
  expect(brief.recent.at(-1)).toMatchObject({ result: 'parked', step: 1 })
  expect(brief.lastDay).toEqual({ day: '2026-12-11', checked: 3, unaided: 2, assisted: 0 })
  expect(brief.profile).toEqual(['Likes examples first'])
  expect(brief.stuck).toBe(false)
})

test('brief stays under 4000 chars with 4000 evidence records and keeps at and overview', () => {
  let data = applyOverview(onPath(), { kind: 'exam', title: 'Final', dates: [{ label: 'Final', date: '2026-12-18' }] }).data
  const c = clock(1_000, '2026-12-11')
  for (let i = 0; i < 4000; i++) data = miss(data, 0, c)
  const evidence = Array.from({ length: 8 }, (_, i) => data.evidence![i]!.id)
  for (let i = 0; i < 12; i++) data = applyStruggles(data, { add: [{ text: 'Note ' + i + ' '.padEnd(150, 'x'), evidence }] }, c).data
  const notes = Array.from({ length: 24 }, (_, i) => ({ id: 'p' + i, text: 'x'.repeat(160), kind: 'observed' as const, updated: i }))
  const text = learnerBrief(data, { version: 1, notes }, 2 * day, '2026-12-12', 'lesson')
  expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(4000)
  const brief = JSON.parse(text)
  expect(brief.at).toBeDefined()
  expect(brief.overview.title).toBe('Final')
})

test('three recorded misses with a hint and a walkthrough make the brief stuck', () => {
  let data = onPath()
  const at = stepAt(data)!
  data = recordStep(noteHelp(data, at, 'hint'), at, 'mismatch', true, clock(1_000))
  data = recordStep(noteHelp(data, at, 'walkthrough'), at, 'mismatch', true, clock(2_000))
  expect(JSON.parse(learnerBrief(data, undefined, 3_000, '2026-12-12', 'check')).stuck).toBe(false)
  data = recordStep(data, at, 'mismatch', true, clock(3_000))
  expect(JSON.parse(learnerBrief(data, undefined, 4_000, '2026-12-12', 'lesson')).stuck).toBe(true)
  expect(JSON.parse(learnerBrief(data, undefined, 4_000, '2026-12-12', 'check')).stuck).toBe(true)
})

test('check mode includes only stuck and profile', () => {
  const brief = JSON.parse(learnerBrief(onPath(), undefined, 1_000, '2026-12-12', 'check'))
  expect(brief).toEqual({ stuck: false, profile: [] })
})

test('the brief counts slips per task, never per record, and never the attempts behind them', () => {
  const data: Subject = {
    ...withMemory(),
    evidence: [
      { ...evidence, id: 'e1', slip: 'sign' },
      // The same task checked again is the same task seen with that slip, not a second one.
      { ...evidence, id: 'e2', at: 2, slip: 'sign' },
      { ...evidence, id: 'e3', at: 3, task: 'fedcba9876543210', slip: 'sign' },
      { ...evidence, id: 'e4', at: 4, task: 'fedcba9876543211', slip: 'unit' },
    ],
  }
  const brief = JSON.parse(learnerBrief(data, undefined, 10, '2026-12-12', 'lesson'))
  expect(brief.slips).toEqual([
    { slip: 'sign', count: 2 },
    { slip: 'unit', count: 1 },
  ])
  expect(JSON.stringify(brief)).not.toContain('"task"')
})

test('a slip is only stored on a mismatch, and old data with one dropped still loads', () => {
  const mismatched = { ...evidence, id: 'e2', result: 'mismatch' as const, slip: 'sign' as const }
  const old = subject.parse({ ...withMemory(), evidence: [mismatched, { ...evidence, slip: 'sign' }] })
  expect(old.evidence?.map((record) => record.slip)).toEqual(['sign', undefined])
})

test('a note naming the topic, containing $x$ or 3.4641 is rejected', () => {
  const data = { ...onPath(), sources: [] }
  expect(acceptProfileText('Learns best from a worked example first', data)).toBe(true)
  expect(acceptProfileText('Struggles with sampling distributions', data)).toBe(false)
  expect(acceptProfileText('Forgets $x$ notation', data)).toBe(false)
  expect(acceptProfileText('Answered 3.4641 quickly', data)).toBe(false)
  expect(acceptProfileText('Got 16 right', data)).toBe(false)
  expect(acceptProfileText('Uses \\frac a lot', data)).toBe(false)
  const withOverview = applyOverview(data, { title: 'STAT final' }).data
  expect(acceptProfileText('Nervous before the stat final', withOverview)).toBe(false)
})

test('a said note is kept over an older observed note at the 24 limit', () => {
  const notes = Array.from({ length: 24 }, (_, i) => ({
    id: 'n' + i,
    text: 'Note ' + (i < 12 ? 'one' : 'two'),
    kind: i === 0 ? ('said' as const) : ('observed' as const),
    updated: i,
  }))
  let n = 0
  const { profile, added, rejected } = applyProfile(
    { version: 1, notes },
    { add: [{ text: 'Prefers short sessions', kind: 'said' }, { text: 'Hates $math$', kind: 'observed' }], remove: ['n5'] },
    onPath(),
    99,
    () => 'new' + n++,
  )
  expect(added).toBe(1)
  expect(rejected).toBe(1)
  expect(profile.notes).toHaveLength(24)
  expect(profile.notes.some((x) => x.id === 'n5')).toBe(false)
  expect(profile.notes[0]!.id).toBe('n0')
  expect(profile.notes.at(-1)).toMatchObject({ id: 'new0', text: 'Prefers short sessions', kind: 'said', updated: 99 })
  const full = applyProfile(profile, { add: [{ text: 'Likes diagrams', kind: 'said' }] }, onPath(), 100, () => 'x')
  expect(full.profile.notes).toHaveLength(24)
  expect(full.profile.notes.some((x) => x.id === 'n1')).toBe(false)
  expect(full.profile.notes[0]!.id).toBe('n0')
  expect(learnerProfile.safeParse(full.profile).success).toBe(true)
})

test('one-item overview patches add to earlier items and update by label', () => {
  let data = applyOverview(onPath(), { kind: 'test', title: 'ACT', measures: [{ label: 'Math', target: '32', best: '27' }] }).data
  data = applyOverview(data, { measures: [{ label: 'English', target: '30' }] }).data
  data = applyOverview(data, { measures: [{ label: 'math', best: '29' }] }).data
  expect(data.overview?.measures).toEqual([
    { label: 'math', target: '32', best: '29' },
    { label: 'English', target: '30' },
  ])
  data = applyOverview(data, { dates: [{ label: 'Test day', date: '2027-02-06' }] }).data
  data = applyOverview(data, { dates: [{ label: 'Registration', date: '2027-01-10' }] }).data
  expect(data.overview?.dates.map((d) => d.label)).toEqual(['Test day', 'Registration'])
  expect(subject.safeParse(data).success).toBe(true)
})

function missTimes(data: Subject, times: number) {
  let next = answered(data, '4')
  for (let i = 0; i < times; i++)
    next = finishTurn(next, next, { text: 'Not quite.', move: 'retry' }, checkShare(next), clock(1000 + i)).data
  return next
}

test('a park reply with a new exercise moves the board even after misses', () => {
  const sent = missTimes(onPath(), 3)
  const reply = { text: 'Set this aside.', move: 'park' as const, park: { reason: 'Stuck.', returnBy: '2026-12-14' }, tool: twoStep }
  const { data } = finishTurn(sent, sent, reply, questionShare(sent), clock(2000))
  expect(mainThread(data).current).toBe(mainThread(data).entries.length - 1)
})

test('Next exercise after a miss moves the board to the new exercise', () => {
  const sent = missTimes(onPath(), 1)
  const share = { ...lessonContext(sent, 1, [], 'next'), refs: [], id: sent.id, install: 'local' as const, model: 'gemini-4-neon-medium' as const, revision: 1 }
  const { data } = finishTurn(sent, sent, { text: 'Here is another.', tool: twoStep }, share, clock(2000))
  expect(mainThread(data).current).toBe(mainThread(data).entries.length - 1)
})

test('an auto-applied plan keeps the learner where they moved during the request', () => {
  const sent = onPath()
  const live = changeMain(sent, { current: 0 })
  const plan = { outcome: 'Pass', reason: 'Quicker.', next: 1, steps: [{ topic: 'Intervals', task: 'CIs', minutes: 20 }] }
  const { data } = finishTurn(sent, live, { text: 'Switching.', tool: twoStep, plan }, questionShare(sent), clock())
  expect(data.journey?.next).toBe('intervals')
  expect(mainThread(data).current).toBe(0)
})

test('finishing a board from another topic does not move the path; unpark points it back', () => {
  const data = changeMain(onPath(), {
    entries: [...mainThread(onPath()).entries.slice(0, 1), { ...mainThread(onPath()).entries[1]!, topicId: 'testing' }],
  })
  const moved = recordStep(data, atStep(data, 1), 'match', true, clock())
  expect(moved.journey?.next).toBe('sampling')
  const ahead = { ...onPath(), journey: { ...onPath().journey!, next: 'testing' } }
  const parked = parkStep(ahead, atStep(ahead, 0), { reason: 'Later', returnBy: '2026-12-14' }, clock())
  expect(unpark(parked.data, parked.parkId).journey?.next).toBe('sampling')
})

test('a text-only reply naming a path step does not move the path', () => {
  const sent = onPath()
  const { data } = finishTurn(sent, sent, { text: 'We could do testing next.', pathStep: 'Testing' }, questionShare(sent), clock())
  expect(data.journey?.next).toBe('sampling')
})

test('checkpoint feedback is checked against the open board even if the reply carries a tool', () => {
  const sent = answered(onPath(), '4')
  const reply = { text: 'The SD will be 3.46.', move: 'retry' as const, tool: activity.parse({ kind: 'quiz', title: 'Other', answer: 'yes', why: 'Because.' }) }
  const { reply: shown } = finishTurn(sent, sent, reply, checkShare(sent), clock())
  expect(shown.text).toBe('The SD will be ▢.')
})

test('reopening a Learn board sends the open exercise as visible work alongside learner.at', () => {
  const saved = onPath()
  const reopenedSessionStart = mainThread(saved).entries.length
  const ctx = lessonContext(saved, reopenedSessionStart, [])
  expect(ctx.previous).toBe(false)
  expect(JSON.parse(ctx.focus)).toMatchObject({
    kind: 'steps',
    title: 'Difference of two sample means',
    step: 1,
    ask: 'Find the mean of $D$.',
  })
  const brief = JSON.parse(learnerBrief(saved, undefined, 2_000, '2026-12-12', 'lesson'))
  expect(brief.at).toEqual({
    topicId: 'sampling',
    title: 'Difference of two sample means',
    step: 1,
  })
})

test('finishLesson rejects a reply built against a stale subject, thread, path or full thread', () => {
  const sent = onPath()
  const share = questionShare(sent)
  const reply = { text: 'Ok.' }
  const reject = (live: Subject, from = sent) => expect(() => finishLesson(from, live, reply, share)).toThrow('Stale reply')
  reject({ ...sent, id: 'other' })
  reject({ ...sent, active: 'elsewhere', threads: sent.threads.map((t) => ({ ...t, id: 'elsewhere' })) })
  reject({ ...sent, journey: { ...sent.journey!, steps: [...sent.journey!.steps] } })
  const thread = mainThread(sent)
  const full = changeMain(sent, { entries: Array.from({ length: 500 }, () => thread.entries[0]!), current: 0 })
  reject(full, full)
  // Moving along the same path is not stale.
  expect(() => finishLesson(sent, { ...sent, journey: { ...sent.journey!, next: 'intervals' } }, reply, share)).not.toThrow()
})

test('a plain question never records an attempt or help, whatever move the teacher offers', () => {
  const sent = onPath()
  for (const move of ['retry', 'continue'] as const) {
    for (const request of [undefined, 'next', 'recall'] as const) {
      const share = { ...lessonContext(sent, 1, [], request), refs: [], id: sent.id, install: 'local' as const, model: 'gemini-4-neon-medium' as const, revision: 1 }
      const { data } = finishTurn(sent, sent, { text: 'A factor divides evenly.', move }, share, clock())
      expect(data.evidence ?? []).toEqual([])
      expect(data.pendingHelp).toBeUndefined()
    }
  }
})

// Pins today's behaviour: the teacher's resolve flips an active struggle with no evidence check.
// If resolution should need an unaided match, change applyStruggles and this test together.
test('today a teacher resolve marks an active struggle resolved even while the latest evidence is a miss (pinned, undecided rule)', () => {
  const data = { ...withMemory(), evidence: [evidence, { ...evidence, id: 'e2', at: 2, result: 'mismatch' as const }] }
  const result = applyStruggles(data, { resolve: ['s1'] }, clock())
  expect(result.data.struggles?.[0]?.status).toBe('resolved')
  expect(result.saved?.kind).toBe('struggle')
})
