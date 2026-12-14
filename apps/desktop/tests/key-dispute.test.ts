import { expect, test } from 'vitest'
import {
  addModule,
  applyWorkspaceTurn,
  beatTaskKey,
  changeMain,
  createActivityModule,
  evidenceTaskId,
  learnerBrief,
  lessonContext,
  localEntry,
  newSubject,
  openKeyDispute,
  pathLevels,
  recordBeatEvidence,
  resolveKeyDispute,
  stepAt,
  stuckAt,
  updateModuleWork,
  type Clock,
} from '../src/app'
import {
  activity,
  blankWork,
  keyDispute,
  subject,
  type Beat,
  type EvidenceRecord,
  type KeyDispute,
  type Share,
  type Subject,
} from '../src/contracts'

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

function record(patch: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'e1',
    thread: 'first',
    at: 1,
    day: '2026-12-12',
    topicId: 'original-0',
    board: 0,
    step: 0,
    task: '0123456789abcdef',
    result: 'match',
    keyed: true,
    help: none,
    ...patch,
  }
}
function onPath(records: EvidenceRecord[] = []): Subject {
  return { ...newSubject('a', 'Stats'), topics: ['Sampling'], evidence: records }
}
// A two-step exercise on the board, so stepAt and stuck have somewhere real to look.
const twoStep = activity.parse({
  kind: 'steps',
  title: 'Means',
  steps: [
    { ask: 'Find the mean of $D$.', why: 'Subtract.', check: { value: 7 } },
    { ask: 'Find the SD of $D$.', why: 'Add variances.', check: { value: 3 } },
  ],
})
function onBoard(records: EvidenceRecord[] = []): Subject {
  const data = changeMain(newSubject('a', 'Stats'), {
    entries: [localEntry(), { ...localEntry(twoStep), topicId: 'original-0' }],
    current: 1,
  })
  return { ...data, topics: ['Sampling'], evidence: records }
}
function clock(now: number, day = '2026-12-12'): Clock {
  return { now, day, id: () => 'd' + now }
}
const disputeOf = (data: Subject) => data.keyDisputes?.[0]
const taskOf = (i: number) => i.toString(16).padStart(16, '0')
const briefOf = (data: Subject, now: number) =>
  JSON.parse(learnerBrief(data, undefined, now, '2026-12-12', 'lesson'))

test('old subjects without disputes parse unchanged', () => {
  const data = newSubject('a', 'Stats')
  expect(subject.parse(data)).toEqual(data)
  expect(subject.parse(data).keyDisputes).toBeUndefined()
  expect(subject.parse({ ...data, keyDisputes: [] }).keyDisputes).toEqual([])
})

test('a key dispute is bounded and strict', () => {
  const base = onPath()
  const dispute = { id: 'd1', task: '0123456789abcdef', at: 2, day: '2026-12-12' }
  expect(keyDispute.parse(dispute)).toEqual(dispute)
  expect(
    keyDispute.parse({
      ...dispute,
      note: 'The key says 4, but 2 + 2 is 4.',
      resolution: { at: 3, by: 'learner', outcome: 'key-corrected' },
    }).resolution?.outcome,
  ).toBe('key-corrected')
  expect(subject.safeParse({ ...base, keyDisputes: [dispute] }).success).toBe(true)
  expect(subject.safeParse({ ...base, keyDisputes: [{ ...dispute, task: 'xyz' }] }).success).toBe(false)
  expect(subject.safeParse({ ...base, keyDisputes: [{ ...dispute, note: 'x'.repeat(301) }] }).success).toBe(false)
  expect(subject.safeParse({ ...base, keyDisputes: [{ ...dispute, extra: true }] }).success).toBe(false)
  expect(
    subject.safeParse({ ...base, keyDisputes: [{ ...dispute, resolution: { at: 3, by: 'model', outcome: 'key-stands' } }] })
      .success,
  ).toBe(false)
  expect(
    subject.safeParse({ ...base, keyDisputes: [{ ...dispute, resolution: { at: 3, by: 'learner', outcome: 'unsure' } }] })
      .success,
  ).toBe(false)
  const many = Array.from({ length: 201 }, (_, i) => ({ ...dispute, id: 'd' + i }))
  expect(subject.safeParse({ ...base, keyDisputes: many.slice(0, 200) }).success).toBe(true)
  expect(subject.safeParse({ ...base, keyDisputes: many }).success).toBe(false)
})

test('a resolution cannot predate the dispute it settles', () => {
  const dispute = { id: 'd1', task: '0123456789abcdef', at: 5, day: '2026-12-12' }
  expect(
    keyDispute.safeParse({ ...dispute, resolution: { at: 4, by: 'learner', outcome: 'key-corrected' } }).success,
  ).toBe(false)
  expect(
    keyDispute.safeParse({ ...dispute, resolution: { at: 5, by: 'learner', outcome: 'key-corrected' } }).success,
  ).toBe(true)
})

test('the subject keeps dispute ids unique without touching old subjects', () => {
  const base = onPath()
  const disputes = [
    { id: 'd1', task: '0123456789abcdef', at: 2, day: '2026-12-12' },
    { id: 'd2', task: 'fedcba9876543210', at: 3, day: '2026-12-12' },
  ]
  expect(subject.safeParse({ ...base, keyDisputes: disputes }).success).toBe(true)
  expect(subject.safeParse({ ...base, keyDisputes: [disputes[0]!, { ...disputes[1]!, id: 'd1' }] }).success).toBe(false)
})

test('a disputed wrong key cannot make a step independent or with help', () => {
  expect(pathLevels(onPath([record()]), 2).get('original-0')).toBe('independent')
  const disputed = openKeyDispute(onPath([record()]), record().task, 'The key looks wrong', clock(2)).data
  expect(disputeOf(disputed)?.note).toBe('The key looks wrong')
  expect(pathLevels(disputed, 3).get('original-0')).toBe('not checked')

  const assisted = onPath([record({ keyed: false })])
  expect(pathLevels(assisted, 2).get('original-0')).toBe('with help')
  const frozen = openKeyDispute(assisted, record().task, undefined, clock(2)).data
  expect(disputeOf(frozen)?.note).toBeUndefined()
  expect(pathLevels(frozen, 3).get('original-0')).toBe('not checked')
})

test('subjects with no disputes, or a standing key, derive exactly as before', () => {
  const records = [record({ at: 1 }), record({ id: 'e2', at: 2, task: 'fedcba9876543210' })]
  const plain = onPath(records)
  const before = pathLevels(plain, 3)
  expect(pathLevels({ ...plain, keyDisputes: [] }, 3)).toEqual(before)
  const standing = openKeyDispute(plain, records[0]!.task, undefined, clock(2)).data
  const settled = resolveKeyDispute(standing, disputeOf(standing)!.id, 'key-stands', 'teacher', clock(3)).data
  expect(disputeOf(settled)?.resolution).toEqual({ at: 3, by: 'teacher', outcome: 'key-stands' })
  expect(pathLevels(settled, 4)).toEqual(before)
})

test('a corrected key supersedes its old records but a fresh attempt counts again', () => {
  const old = record({ at: 1 })
  const opened = openKeyDispute(onPath([old]), old.task, undefined, clock(2)).data
  const onlyOld = resolveKeyDispute(opened, disputeOf(opened)!.id, 'key-corrected', 'teacher', clock(5)).data
  expect(pathLevels(onlyOld, 7).get('original-0')).toBe('not checked')

  const fresh = record({ id: 'e2', at: 6 })
  const reopened = openKeyDispute(onPath([old, fresh]), old.task, undefined, clock(2)).data
  const corrected = resolveKeyDispute(reopened, disputeOf(reopened)!.id, 'key-corrected', 'teacher', clock(5)).data
  expect(pathLevels(corrected, 7).get('original-0')).toBe('independent')
})

test('at most one open dispute per task, and resolving never mutates', () => {
  const plain = onPath([record()])
  const first = openKeyDispute(plain, record().task, undefined, clock(2))
  expect(plain.keyDisputes).toBeUndefined()
  expect(first.data.keyDisputes).toHaveLength(1)
  expect(openKeyDispute(first.data, record().task, 'again', clock(3)).data).toBe(first.data)
  expect(openKeyDispute(first.data, 'not-a-task', undefined, clock(3)).data).toBe(first.data)

  const resolved = resolveKeyDispute(first.data, disputeOf(first.data)!.id, 'key-stands', 'learner', clock(4))
  expect(resolved.data).not.toBe(first.data)
  expect(first.data.keyDisputes?.[0]?.resolution).toBeUndefined()
  expect(resolveKeyDispute(resolved.data, disputeOf(first.data)!.id, 'key-corrected', 'teacher', clock(5)).data).toBe(
    resolved.data,
  )
  expect(openKeyDispute(resolved.data, record().task, undefined, clock(6)).data.keyDisputes).toHaveLength(2)
})

test('opening and resolving are undoable, and undo restores the same levels', () => {
  const plain = onPath([record()])
  const independent = pathLevels(plain, 7)
  const opened = openKeyDispute(plain, record().task, 'The key looks wrong', clock(2))
  expect(opened.saved?.kind).toBe('dispute')
  expect(pathLevels(opened.data, 7).get('original-0')).toBe('not checked')
  const unopened = opened.saved!.undo!(opened.data)
  expect(unopened.keyDisputes).toBeUndefined()
  expect(pathLevels(unopened, 7)).toEqual(independent)

  const before = pathLevels(opened.data, 7)
  const corrected = resolveKeyDispute(opened.data, disputeOf(opened.data)!.id, 'key-corrected', 'teacher', clock(5))
  expect(pathLevels(corrected.data, 7).get('original-0')).toBe('not checked')
  expect(corrected.saved?.kind).toBe('dispute')
  const undone = corrected.saved!.undo!(corrected.data)
  expect(disputeOf(undone)?.resolution).toBeUndefined()
  expect(pathLevels(undone, 7)).toEqual(before)
  expect(subject.safeParse(undone).success).toBe(true)
})

test('an opening’s Undo after the claim was settled does nothing and says why', () => {
  const plain = onPath([record()])
  const opened = openKeyDispute(plain, record().task, undefined, clock(2))
  const id = disputeOf(opened.data)!.id

  const corrected = resolveKeyDispute(opened.data, id, 'key-corrected', 'teacher', clock(5))
  expect(opened.saved?.refusal?.(corrected.data)).toBe('That dispute is already settled.')
  const afterCorrection = opened.saved!.undo!(corrected.data)
  expect(afterCorrection).toBe(corrected.data)
  expect(disputeOf(afterCorrection)?.resolution).toEqual({ at: 5, by: 'teacher', outcome: 'key-corrected' })

  const withdrawn = resolveKeyDispute(opened.data, id, 'key-stands', 'learner', clock(4))
  const afterWithdrawal = opened.saved!.undo!(withdrawn.data)
  expect(afterWithdrawal).toBe(withdrawn.data)
  expect(disputeOf(afterWithdrawal)?.resolution?.outcome).toBe('key-stands')

  // While it is still open, Undo works as before.
  expect(opened.saved?.refusal?.(opened.data)).toBeUndefined()
})

test('the cap drops the oldest standing key, never a freeze or a supersession', () => {
  const standing = (id: string, task: string, at: number): KeyDispute => ({
    id,
    task,
    at,
    day: '2026-12-12',
    resolution: { at: at + 1, by: 'teacher', outcome: 'key-stands' },
  })
  const crowded: KeyDispute[] = [
    ...Array.from({ length: 198 }, (_, i) => standing('s' + i, taskOf(i), 100 + i)),
    standing('older-standing', taskOf(900), 5),
    { id: 'still-open', task: taskOf(901), at: 6, day: '2026-12-12' },
  ]
  const settled = openKeyDispute({ ...onPath(), keyDisputes: crowded }, taskOf(902), undefined, clock(9))
  expect(settled.reason).toBeUndefined()
  expect(settled.saved?.kind).toBe('dispute')
  expect(settled.data.keyDisputes).toHaveLength(200)
  expect(settled.data.keyDisputes?.some((d) => d.id === 'older-standing')).toBe(false)
  expect(settled.data.keyDisputes?.some((d) => d.id === 'still-open')).toBe(true)
  expect(settled.data.keyDisputes?.at(-1)?.task).toBe(taskOf(902))
  expect(subject.safeParse(settled.data).success).toBe(true)
})

test('a full list of corrections still accepts a new claim without changing any level', () => {
  const superseded = record({ id: 'old', task: taskOf(0), at: 1 })
  const after = record({ id: 'fresh', task: taskOf(0), at: 4 })
  const corrections: KeyDispute[] = Array.from({ length: 200 }, (_, i) => ({
    id: 'c' + i,
    task: taskOf(i),
    at: 2,
    day: '2026-12-12',
    resolution: { at: 3, by: 'teacher', outcome: 'key-corrected' },
  }))
  const crowded = { ...onPath([superseded, after]), keyDisputes: corrections }
  const levels = pathLevels(crowded, 10)
  expect(levels.get('original-0')).toBe('independent')

  const opened = openKeyDispute(crowded, taskOf(500), 'New claim', clock(9))
  expect(opened.reason).toBeUndefined()
  expect(opened.data.keyDisputes).toHaveLength(200)
  // The oldest correction goes, with the record it superseded, so nothing derived changes.
  expect(opened.data.keyDisputes?.some((d) => d.id === 'c0')).toBe(false)
  expect(opened.data.evidence?.map((r) => r.id)).toEqual(['fresh'])
  expect(pathLevels(opened.data, 10)).toEqual(levels)
  expect(subject.safeParse(opened.data).success).toBe(true)
})

test('a full dispute list says so instead of silently keeping the old data', () => {
  const frozen: KeyDispute[] = Array.from({ length: 200 }, (_, i) => ({
    id: 'd' + i,
    task: taskOf(i),
    at: 1,
    day: '2026-12-12',
  }))
  const full = { ...onPath(), keyDisputes: frozen }
  const refused = openKeyDispute(full, taskOf(200), undefined, clock(9))
  expect(refused.data).toBe(full)
  expect(refused.saved).toBeUndefined()
  expect(refused.reason).toBeTruthy()
})

test('the brief sees what the learner sees, and carries the open claim', () => {
  const at = stepAt(onBoard())!
  const task = '0123456789abcdef'
  const here = (id: string, patch: Partial<EvidenceRecord>): EvidenceRecord =>
    record({ id, thread: at.thread, board: at.board, step: at.step, task, ...patch })
  const data = onBoard([
    here('ok', { at: 1 }),
    here('m1', { at: 2, result: 'mismatch', help: { ...none, hint: 1 } }),
    here('m2', { at: 3, result: 'mismatch', help: { ...none, walkthrough: true } }),
    here('m3', { at: 4, result: 'retry' }),
  ])
  const before = briefOf(data, 10)
  expect(before.path[0]).toEqual({ id: 'original-0', topic: 'Sampling', level: 'independent' })
  expect(before.stuck).toBe(true)
  expect(before.disputes).toBeUndefined()
  expect(stuckAt(data)).toBe(true)

  const opened = openKeyDispute(data, task, 'The key says 4, but 2 + 2 is 4.', clock(10)).data
  const after = briefOf(opened, 11)
  expect(after.path[0].level).toBe('not checked')
  expect(after.stuck).toBe(false)
  expect(stuckAt(opened)).toBe(false)
  expect(after.disputes).toEqual([
    { topic: 'Sampling', step: at.step + 1, day: '2026-12-12', note: 'The key says 4, but 2 + 2 is 4.' },
  ])
  expect(after.disputeCount).toBe(1)
})

test('the brief shows at most three open disputes, newest first, notes trimmed', () => {
  let data = onPath([])
  for (let i = 0; i < 4; i++)
    data = openKeyDispute(data, taskOf(i), 'Claim ' + i + ' ' + 'x'.repeat(150), clock(10 + i)).data
  const brief = briefOf(data, 20)
  expect(brief.disputeCount).toBe(4)
  expect(brief.disputes).toHaveLength(3)
  expect(brief.disputes.map((d: { note: string }) => d.note.slice(0, 8))).toEqual(['Claim 3 ', 'Claim 2 ', 'Claim 1 '])
  expect(brief.disputes[0].note).toHaveLength(120)
  expect(brief.disputes[0].task).toBe(taskOf(3))
})

test('a full brief trims claims to one short note before the parked steps and watch-for notes go', () => {
  const at = stepAt(onBoard())!
  const evidence = Array.from({ length: 4000 }, (_, i) =>
    record({
      id: '00000000-0000-0000-0000-' + String(i).padStart(12, '0'),
      thread: at.thread,
      board: at.board,
      step: at.step,
      at: i,
      day: '2026-12-12',
    }),
  )
  const keyDisputes: KeyDispute[] = Array.from({ length: 200 }, (_, i) => ({
    id: 'd' + i,
    task: taskOf(i),
    at: i,
    day: '2026-12-12',
    note: 'Claim ' + i + ' ' + 'x'.repeat(120),
  }))
  const notes = Array.from({ length: 24 }, (_, i) => ({
    id: 'p' + i,
    text: 'x'.repeat(160),
    kind: 'observed' as const,
    updated: i,
  }))
  const parked: Subject['parked'] = Array.from({ length: 30 }, (_, i) => ({
    id: 'pk' + i,
    thread: at.thread,
    board: at.board,
    step: at.step,
    topicId: 'original-0',
    reason: 'x'.repeat(160),
    returnBy: '2026-12-14',
  }))
  const struggles: Subject['struggles'] = Array.from({ length: 12 }, (_, i) => ({
    id: 's' + i,
    text: 'x'.repeat(200),
    evidence: evidence.slice(0, 8).map((r) => r.id),
    status: 'active' as const,
  }))
  const text = learnerBrief(
    { ...onBoard(evidence), keyDisputes, parked, struggles },
    { version: 1, notes },
    5_000,
    '2026-12-12',
    'lesson',
  )
  expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(4000)
  const brief = JSON.parse(text)
  // The claim is the one thing the teacher cannot see anywhere else, so it stays, shortened.
  expect(brief.disputeCount).toBe(200)
  expect(brief.disputes).toHaveLength(1)
  expect(brief.disputes[0].note).toHaveLength(60)
  expect(brief.disputes[0].note).toContain('Claim 199')
  // The profile, the parked steps and the watch-for notes give way first, in that order.
  expect(brief.profile).toBeUndefined()
  expect(brief.comeBack).toBeUndefined()
  expect((brief.watchFor ?? []).length).toBeLessThan(12)
  expect(brief.path).toBeDefined()
})

test('a learner cannot mark a key corrected, and only the teacher can', () => {
  const opened = openKeyDispute(onPath([record()]), record().task, undefined, clock(2)).data
  const id = disputeOf(opened)!.id
  const refused = resolveKeyDispute(opened, id, 'key-corrected', 'learner', clock(3))
  expect(refused.data).toBe(opened)
  expect(refused.saved).toBeUndefined()
  expect(refused.reason).toBeTruthy()
  expect(disputeOf(refused.data)?.resolution).toBeUndefined()

  const byTeacher = resolveKeyDispute(opened, id, 'key-corrected', 'teacher', clock(3)).data
  expect(disputeOf(byTeacher)?.resolution).toEqual({ at: 3, by: 'teacher', outcome: 'key-corrected' })
})

const prompt = 'What is $2 + 2$?'
const keyBeat = (() => {
  const parsed = activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Adding doubles',
    archetype: 'fluency',
    stages: [
      {
        id: 'solve',
        label: 'Solve',
        blocks: [{ kind: 'checkpoint', id: 'cp1', prompt, answerExpr: '4', why: '$2 + 2 = 4$.' }],
      },
    ],
  })
  if (parsed.kind !== 'beat') throw new Error('expected a beat')
  return parsed
})() as Beat

function beatDesk(): Subject {
  const base: Subject = {
    ...newSubject('a', 'Arithmetic'),
    topics: ['Adding'],
    journey: {
      steps: [{ id: 'adding', topic: 'Adding', task: 'Add today', minutes: 10 }],
      next: 'adding',
      reason: 'Add first.',
      accepted: 0,
      archived: [],
    },
  }
  const data = addModule(
    base,
    createActivityModule('beat-1', keyBeat, 1, [], 'agent', 'adding', 0, { role: 'primary' }),
  )
  return updateModuleWork(data, 'beat-1', {
    ...blankWork,
    beat: {
      stage: 0,
      completed: { '0:0': 'clean' },
      inputs: { '0:0': '4' },
      misses: { '0:0': { count: 1, unrecognized: 0, lastKind: 'mismatch', lastMessage: 'Not quite.' } },
      hints: { '0:0': 1 },
      walkthroughOpen: { '0:0': 0 },
      milestoneRevealed: { '0:0': true },
    },
  })
}

const shareOf = (data: Subject): Share => ({
  ...lessonContext(data, 1),
  refs: [],
  id: data.id,
  install: 'local',
  model: 'gemini-4-neon-medium',
  revision: 1,
})

const beatWork = (data: Subject) => {
  const mod = data.workspace?.modules.find((m) => m.id === 'beat-1')
  return mod?.kind === 'activity' ? mod.work.beat : undefined
}

test('a teacher update with a different key settles the claim, clears the work, and the new answer counts', () => {
  const task = evidenceTaskId(beatTaskKey(keyBeat, 0, 0, prompt))
  const opened = openKeyDispute(beatDesk(), task, 'Two plus two is four.', clock(2))
  expect(disputeOf(opened.data)!.task).toBe(task)
  expect(pathLevels(opened.data, 6).get('adding')).toBe('not checked')

  const turn = applyWorkspaceTurn(
    opened.data,
    {
      text: 'The key was five.',
      updateModule: {
        moduleId: 'beat-1',
        blocks: [{ stage: 'solve', block: 1, with: { kind: 'checkpoint', id: 'cp1', prompt, answerExpr: '5', why: '$2 + 2 = 5$.' } }],
      },
    },
    shareOf(opened.data),
    clock(5),
  )
  expect(disputeOf(turn.data)!.resolution).toEqual({ at: 5, by: 'teacher', outcome: 'key-corrected' })
  // Every mark for that block is cleared, so it can be answered again under the new key.
  expect(beatWork(turn.data)?.completed).toEqual({})
  expect(beatWork(turn.data)?.inputs).toEqual({})
  expect(beatWork(turn.data)?.misses).toEqual({})
  expect(beatWork(turn.data)?.hints).toEqual({})
  expect(beatWork(turn.data)?.walkthroughOpen).toEqual({})
  expect(beatWork(turn.data)?.milestoneRevealed).toEqual({})
  const saved = turn.saved.find((c) => c.kind === 'module')!
  expect(saved.label).toBe('Key corrected in Adding doubles')
  expect(pathLevels(turn.data, 6).get('adding')).toBe('not checked')

  // The learner answers the new key: the record is after the correction, so it counts.
  const nextTask = beatTaskKey(
    (() => {
      const mod = turn.data.workspace?.modules.find((m) => m.id === 'beat-1')
      if (mod?.kind !== 'activity' || mod.tool.kind !== 'beat') throw new Error('expected a beat')
      return mod.tool
    })(),
    0,
    0,
    prompt,
  )
  const recorded = recordBeatEvidence(
    turn.data,
    { thread: 'first', board: 0, step: 0 },
    { taskKey: nextTask, result: 'match', keyed: true, help: none, beatComplete: true, topicId: 'adding' },
    clock(6),
  )
  expect(recorded.evidence?.at(-1)?.task).toBe(evidenceTaskId(nextTask))
  expect(pathLevels(recorded, 7).get('adding')).toBe('independent')

  // One Undo puts the old key and the open claim back together.
  const undone = saved.undo!(recorded)
  expect(disputeOf(undone)!.resolution).toBeUndefined()
  const undoneBlock = undone.workspace?.modules.find((m) => m.id === 'beat-1')
  expect(
    undoneBlock?.kind === 'activity' && undoneBlock.tool.kind === 'beat'
      ? undoneBlock.tool.stages[0]?.blocks[0]
      : undefined,
  ).toMatchObject({ answerExpr: '4' })
  expect(subject.safeParse(undone).success).toBe(true)
})

test('a reveal under a corrected key does not taint the answer to the new key', () => {
  const at = { thread: 'first', board: 0, step: 0 }
  const task = beatTaskKey(keyBeat, 0, 0, prompt)
  const evidenceOf = (taskKey: string, result: EvidenceRecord['result'], beatComplete: boolean) => ({
    taskKey,
    result,
    keyed: true,
    help: none,
    beatComplete,
    topicId: 'adding',
  })
  let data = recordBeatEvidence(beatDesk(), at, evidenceOf(task, 'mismatch', false), clock(3))
  data = openKeyDispute(data, evidenceTaskId(task), 'Four is right.', clock(4)).data
  // Show answer under the old key.
  data = recordBeatEvidence(data, at, evidenceOf(task, 'revealed', false), clock(5))
  expect(data.evidence?.at(-1)?.help.revealed).toBe(true)

  const turn = applyWorkspaceTurn(
    data,
    {
      text: 'The key was five.',
      updateModule: {
        moduleId: 'beat-1',
        blocks: [{ stage: 'solve', block: 1, with: { kind: 'checkpoint', id: 'cp1', prompt, answerExpr: '5', why: '$2 + 2 = 5$.' } }],
      },
    },
    shareOf(data),
    clock(6),
  )
  expect(disputeOf(turn.data)!.resolution?.outcome).toBe('key-corrected')

  // The old reveal was superseded by the correction, so this match is unassisted.
  const recorded = recordBeatEvidence(turn.data, at, evidenceOf(task, 'match', true), clock(7))
  expect(recorded.evidence?.at(-1)?.help).toEqual(none)
  expect(pathLevels(recorded, 8).get('adding')).toBe('independent')
})

test('a teacher update that changes both the prompt and the key still settles the claim', () => {
  const task = evidenceTaskId(beatTaskKey(keyBeat, 0, 0, prompt))
  const opened = openKeyDispute(beatDesk(), task, 'Four is right.', clock(2))
  const newPrompt = 'What is $1 + 6$?'
  const turn = applyWorkspaceTurn(
    opened.data,
    {
      text: 'I wrote the wrong question.',
      updateModule: {
        moduleId: 'beat-1',
        blocks: [
          { stage: 'solve', block: 1, with: { kind: 'checkpoint', id: 'cp1', prompt: newPrompt, answerExpr: '7', why: '$1 + 6 = 7$.' } },
        ],
      },
    },
    shareOf(opened.data),
    clock(5),
  )
  // The claim was opened under the old prompt; a moved task hash must not strand it.
  expect(disputeOf(turn.data)!.resolution).toEqual({ at: 5, by: 'teacher', outcome: 'key-corrected' })
  expect(turn.saved.find((c) => c.kind === 'module')!.label).toBe('Key corrected in Adding doubles')
  const mod = turn.data.workspace?.modules.find((m) => m.id === 'beat-1')
  if (mod?.kind !== 'activity' || mod.tool.kind !== 'beat') throw new Error('expected a beat')
  expect(evidenceTaskId(beatTaskKey(mod.tool, 0, 0, newPrompt))).not.toBe(task)
  // The next answer is recorded under the new task, never the settled one.
  expect(
    recordBeatEvidence(
      turn.data,
      { thread: 'first', board: 0, step: 0 },
      { taskKey: beatTaskKey(mod.tool, 0, 0, newPrompt), result: 'match', keyed: true, help: none, beatComplete: true, topicId: 'adding' },
      clock(6),
    ).evidence?.at(-1)?.task,
  ).not.toBe(task)
})

test('a teacher update that leaves the key unchanged leaves the claim open', () => {
  const task = evidenceTaskId(beatTaskKey(keyBeat, 0, 0, prompt))
  const opened = openKeyDispute(beatDesk(), task, undefined, clock(2))
  const turn = applyWorkspaceTurn(
    opened.data,
    {
      text: 'I explained it better.',
      updateModule: {
        moduleId: 'beat-1',
        blocks: [{ stage: 'solve', block: 1, with: { kind: 'checkpoint', id: 'cp1', prompt, answerExpr: '4', why: 'Two and two make four.' } }],
      },
    },
    shareOf(opened.data),
    clock(5),
  )
  expect(turn.data.keyDisputes).toHaveLength(1)
  expect(disputeOf(turn.data)!.resolution).toBeUndefined()
  expect(turn.saved.find((c) => c.kind === 'module')!.label).toBe('Updated Adding doubles')
  expect(pathLevels(turn.data, 6).get('adding')).toBe('not checked')
})

test('undoing one problem’s dispute from History leaves another’s alone', () => {
  const first = openKeyDispute(onPath(), taskOf(1), undefined, clock(2))
  const second = openKeyDispute(first.data, taskOf(2), 'The other one.', clock(3))
  expect(second.data.keyDisputes).toHaveLength(2)
  const afterUndo = second.saved!.undo!(second.data)
  expect(afterUndo.keyDisputes).toHaveLength(1)
  expect(afterUndo.keyDisputes![0]!.task).toBe(taskOf(1))

  const settled = resolveKeyDispute(second.data, second.data.keyDisputes![1]!.id, 'key-stands', 'learner', clock(4))
  const reopened = settled.saved!.undo!(settled.data)
  expect(reopened.keyDisputes).toHaveLength(2)
  expect(reopened.keyDisputes!.every((d) => !d.resolution)).toBe(true)
  expect(reopened.keyDisputes![0]!.task).toBe(taskOf(1))
})

test('evidenceTaskId is the task the evidence record carries', () => {
  const taskKey = beatTaskKey(keyBeat, 0, 0, prompt)
  const recorded = recordBeatEvidence(
    beatDesk(),
    { thread: 'first', board: 0, step: 0 },
    { taskKey, result: 'mismatch', keyed: true, help: none, beatComplete: false, topicId: 'adding' },
    clock(3),
  )
  expect(evidenceTaskId(taskKey)).toMatch(/^[0-9a-f]{16}$/)
  expect(recorded.evidence?.at(-1)?.task).toBe(evidenceTaskId(taskKey))
})
