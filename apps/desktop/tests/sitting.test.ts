import { expect, test } from 'vitest'
import {
  abandon,
  activeSitting,
  addChatMessage,
  addModuleNote,
  answer,
  answerBlindReview,
  applyModuleUpdate,
  applyWrapper,
  applyWorkspaceTurn,
  addBankEntry,
  bankLookupItems,
  blindReviewItems,
  beatBlockKey,
  beatTaskKey,
  buildMixedSet,
  checkItem,
  closeModule,
  compareBlindReview,
  confirmBankEntry,
  createActivityModule,
  addModule,
  editBankEntry,
  ensureWorkspace,
  focusModule,
  evidenceTaskId,
  finishTurn,
  flag,
  freshBeatVariant,
  lessonContext,
  localAnswer,
  learnerBrief,
  localAnswerFor,
  localEntry,
  minimizeModule,
  newSubject,
  openModule,
  nextBeatHint,
  nextMilestoneHint,
  noteHelp,
  openBankModule,
  parkStep,
  parseLesson,
  pinBankEntry,
  proposeBankEntries,
  recordBeatEvidence,
  recordConfusion,
  recordDrillOutcome,
  recordReviewResult,
  recordStep,
  removeBankEntry,
  reviewCandidates,
  saveSheet,
  revealChatSpoiler,
  revealModuleIntroSpoiler,
  revealModuleNoteSpoiler,
  reviewCheckpoint,
  setModuleIntro,
  setSittingClock,
  sittingAllows,
  sittingHelpKinds,
  sittingMissReview,
  sittingTime,
  startDrill,
  startSitting,
  subjectBankLookupItems,
  subjectItems,
  submit,
  tagMiss,
  toggleSittingClock,
  updateModuleWork,
  wrapperQuestions,
  type Clock,
} from '../src/app'
import {
  bankEntry,
  beat,
  blankWork,
  classContract,
  parseSubjectForLoad,
  sittingRun,
  subject,
  type BankEntry,
  type Beat,
  type EvidenceRecord,
  type Share,
  type Subject,
} from '../src/contracts'
import { addDays, earnsRetention, planReview, reviewLadder, rollupEvidence, stepProgress } from '../src/learning'

const day = '2026-12-14'
const now = Date.UTC(2026, 11, 14, 10)
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10)
let seq = 0
function clock(at = now, on = day): Clock {
  return { now: at, day: on, id: () => `sit-${++seq}` }
}

const algebra: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Residuals',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Find the residual for x = 2.',
          answerExpr: '1',
          why: 'Observed minus fitted.',
          hints: ['Subtract the fitted value.'],
          walkthrough: { title: 'Similar', steps: [{ how: 'Subtract.', why: 'Definition.' }] },
          variants: [
            { prompt: 'Find the residual for x = 3.', answerExpr: '2', why: '6 - 4 = 2.' },
          ],
        },
      ],
    },
  ],
})

const geometry: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Areas',
  archetype: 'fluency',
  stages: [
    {
      id: 'run',
      label: 'Run',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'area',
          prompt: 'Compute the area.',
          check: { value: 4, hint: 'Base times height.' },
          why: 'Area.',
        },
      ],
    },
  ],
})

const formula: BankEntry = bankEntry.parse({
  id: 'b-sheet',
  kind: 'formula',
  title: 'MSE',
  body: 'MSE = SSE / (n - p)',
  topic: 'algebra',
  source: { kind: 'learner', label: 'Typed it in' },
  status: 'confirmed',
  by: 'learner',
  createdAt: 1,
  updatedAt: 1,
})

const otherEntry: BankEntry = bankEntry.parse({
  ...formula,
  id: 'b-other',
  title: 'Variance',
  body: 'Var(X) = E[X^2] - E[X]^2',
})

function baseSubject(withExam = true): Subject {
  let data = newSubject('sit-1', 'Exam prep')
  data = addModule(
    data,
    createActivityModule('beat-mod', algebra, 10, [], 'agent', 'algebra', 0, { role: 'primary' }),
  )
  data = {
    ...data,
    topics: ['algebra', 'geometry'],
    contract: {
      exam: {
        sheet: 'one side, handwritten',
        ...(withExam ? { date: '2026-12-20' } : {}),
      },
    },
    sheet: { entryIds: ['b-sheet'], updatedAt: 1 },
    bank: [formula, otherEntry],
    threads: [
      {
        ...data.threads[0]!,
        entries: [
          { ...localEntry(algebra), topicId: 'algebra' },
          { ...localEntry(geometry), topicId: 'geometry' },
        ],
        current: 0,
      },
    ],
  }
  return data
}

function itemId(data: Subject, match: (item: ReturnType<typeof subjectItems>[number]) => boolean) {
  const found = subjectItems(data).find(match)
  if (!found) throw new Error('missing fixture item')
  return found.id
}

function evidenceFor(data: Subject, task: string, patch: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'old-' + task,
    thread: 'first',
    at: 100,
    day: '2026-12-10',
    topicId: 'algebra',
    board: 0,
    step: 0,
    task,
    result: 'match',
    keyed: true,
    help: { hint: 0, walkthrough: false, visual: false, revealed: false },
    ...patch,
  }
}

// ---- Start and clock ----

test('startSitting needs an exam date and items, and an old subject without the fields still parses', () => {
  const old = newSubject('old', 'Old')
  const noDate = baseSubject(false)
  expect(startSitting(noDate, clock()).reason).toMatch(/exam date/i)
  const noItems: Subject = {
    ...baseSubject(),
    bank: undefined,
    sheet: undefined,
    threads: [{ ...baseSubject().threads[0]!, entries: [localEntry()] }],
  }
  expect(startSitting(noItems, clock()).reason).toMatch(/needs at least one item/i)
  const rawBadDate = { ...baseSubject(), contract: { exam: { date: 'not-a-date' } } }
  expect(subject.safeParse(rawBadDate).success).toBe(false)
  const badDate = parseSubjectForLoad(rawBadDate)
  expect(badDate.data.contract?.exam?.date).toBeUndefined()
})

test('startSitting refuses without changing the subject when an item cannot be snapshotted', () => {
  const base = baseSubject()
  const item = subjectItems(base).find((candidate) => candidate.ref.kind === 'checkpoint')!
  let reads = 0
  const flaky: Subject = {
    ...base,
    get threads() {
      reads += 1
      return reads === 1 ? base.threads : []
    },
  }
  const started = startSitting(flaky, clock(), { itemIds: [item.id] })
  expect(started.reason).toBe('A sitting item could not be snapshotted.')
  expect(started.sitting).toBeUndefined()
  expect(started.data).toBe(flaky)
  expect(started.data.sitting).toBeUndefined()
})

test('a sitting starts active with the clock hidden by default and can be shown on request', () => {
  const started = startSitting(baseSubject(), clock(), {
    itemIds: [
      itemId(baseSubject(), (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0),
      itemId(baseSubject(), (i) => i.ref.kind === 'bank'),
    ],
  })
  expect(started.reason).toBeUndefined()
  const sitting = activeSitting(started.data)!
  expect(sitting).toMatchObject({ status: 'active', clockVisible: false, timing: { mode: 'untimed' } })
  expect(sitting.itemIds).toHaveLength(2)
  expect(subject.safeParse(started.data).success).toBe(true)
  const shown = setSittingClock(started.data, true).data
  expect(activeSitting(shown)?.clockVisible).toBe(true)
  expect(toggleSittingClock(shown).data.sitting?.clockVisible).toBe(false)
  // A second start while one is active is refused.
  expect(startSitting(started.data, clock(now + 1000)).reason).toMatch(/already in progress/)
})

test('a timed sitting refuses answers after its explicit limit and reports remaining time only from passed clocks', () => {
  const started = startSitting(baseSubject(), clock(), {
    itemIds: [itemId(baseSubject(), (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)],
    timing: { mode: 'timed', minutes: 50 },
  })
  const sitting = started.data.sitting!
  expect(sittingTime(sitting, now + 10 * 60_000)).toMatchObject({
    visible: false,
    elapsedMs: 600_000,
    remainingMs: 40 * 60_000,
    expired: false,
  })
  expect(sittingTime(sitting, now + 50 * 60_000).expired).toBe(true)
  const id = sitting.itemIds[0]!
  expect(answer(started.data, id, '1', now + 49 * 60_000).reason).toBeUndefined()
  expect(answer(started.data, id, '1', now + 50 * 60_000).reason).toMatch(/time is up/i)
})

// ---- Answer, flag, submit, abandon ----

test('answer and flag keep the work, and an incomplete sitting abandons with no negative evidence for unanswered items', () => {
  const data = baseSubject()
  const ids = [
    itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0),
    itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 1),
    itemId(data, (i) => i.stem === 'Compute the area.'),
  ]
  const started = startSitting(data, clock(), { itemIds: ids })
  let live = answer(started.data, ids[0]!, '1', now + 1000).data
  live = flag(live, ids[1]!, true, now + 1500).data
  expect(live.sitting?.answers?.[ids[0]!]).toMatchObject({ input: '1', at: now + 1000 })
  expect(live.sitting?.flags).toEqual([ids[1]!])
  const abandoned = abandon(live, clock(now + 2000))
  expect(abandoned.reason).toBeUndefined()
  expect(abandoned.data.sitting).toMatchObject({
    status: 'incomplete',
    endedAt: now + 2000,
    answers: { [ids[0]!]: { input: '1', at: now + 1000 } },
    flags: [ids[1]!],
  })
  expect(abandoned.data.evidence ?? []).toEqual(live.evidence ?? [])
  expect(activeSitting(abandoned.data)).toBeUndefined()
  // The work is still there to read, and gate is lifted after abandoning.
  expect(abandoned.data.sitting?.itemIds).toEqual(ids)
  expect(sittingAllows(abandoned.data, 'chat')).toEqual({ allowed: true })
})

test('submitting records per-item evidence under exam conditions and never writes negative evidence for blank items', () => {
  const data = baseSubject()
  const baseId = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const areaId = itemId(data, (i) => i.stem === 'Compute the area.')
  const started = startSitting(data, clock(), { itemIds: [baseId, areaId], timing: { mode: 'timed', minutes: 30 } })
  let live = answer(started.data, baseId, '1', now + 60_000).data
  live = answer(live, areaId, '5', now + 120_000).data
  const submitted = submit(live, clock(now + 180_000), dayOf)
  expect(submitted.reason).toBeUndefined()
  expect(submitted.data.sitting?.status).toBe('submitted')
  expect(submitted.data.sitting?.results?.[baseId]).toMatchObject({ correct: true, judged: true, keyed: true })
  expect(submitted.data.sitting?.results?.[areaId]).toMatchObject({ correct: false, judged: true, keyed: true })
  const records = submitted.data.evidence ?? []
  expect(records).toHaveLength(2)
  expect(records[0]).toMatchObject({
    result: 'match',
    keyed: true,
    conditions: 'exam',
    sitting: submitted.data.sitting?.id,
    topicId: 'algebra',
    help: { hint: 0, walkthrough: false, visual: false, revealed: false },
  })
  expect(records[1]).toMatchObject({ result: 'mismatch', conditions: 'exam' })
  expect(stepProgress(records, now + 200_000).get('algebra')?.level).toBe('independent')
  expect(subject.safeParse(submitted.data).success).toBe(true)

  // Blank items produce no evidence at all.
  const second = startSitting(submitted.data, clock(now + 300_000, '2026-12-15'), {
    itemIds: [baseId, areaId],
  })
  const blank = submit(second.data, clock(now + 360_000, '2026-12-15'), dayOf)
  expect((blank.data.evidence ?? []).length).toBe(records.length)
  expect(blank.data.sitting?.results?.[baseId]).toMatchObject({ answered: false, judged: false })
})

test('a bank recall item keeps its sitting result only and writes no evidence record', () => {
  const data = baseSubject()
  const bankId = itemId(data, (i) => i.ref.kind === 'bank' && i.ref.entry === 'b-sheet')
  const started = startSitting(data, clock(), { itemIds: [bankId] })
  const done = submit(answer(started.data, bankId, 'MSE = SSE / (n - p)', now + 1000).data, clock(now + 2000), dayOf)
  expect(done.reason).toBeUndefined()
  expect(done.data.sitting?.results?.[bankId]).toMatchObject({ correct: true, judged: true, keyed: true })
  // The bank never records evidence: no record, and no phantom '' independent topic.
  expect(done.data.evidence ?? []).toEqual(data.evidence ?? [])
  expect(stepProgress(done.data.evidence ?? [], now + 3000).size).toBe(0)
  expect(stepProgress(done.data.evidence ?? [], now + 3000).get('')).toBeUndefined()
})

test('a previously seen answer is not independent, but an unseen fresh variant is', () => {
  const data = baseSubject()
  const tool = algebra
  const baseTask = evidenceTaskId(beatTaskKey(tool, 0, 0, 'Find the residual for x = 2.'))
  const seenSubject: Subject = {
    ...data,
    evidence: [evidenceFor(data, baseTask, { result: 'revealed', keyed: false })],
  }
  const baseId = itemId(seenSubject, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const variantId = itemId(seenSubject, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 1)
  const baseStarted = startSitting(seenSubject, clock(), { itemIds: [baseId] })
  const baseDone = submit(
    answer(baseStarted.data, baseId, '1', now + 1000).data,
    clock(now + 2000),
    dayOf,
  )
  const seenRecord = baseDone.data.evidence!.at(-1)!
  expect(seenRecord).toMatchObject({ result: 'match', conditions: 'exam', help: { revealed: true } })
  expect(stepProgress(baseDone.data.evidence!, now + 5000).get('algebra')?.level).not.toBe('independent')

  const variantStarted = startSitting(seenSubject, clock(), { itemIds: [variantId] })
  const variantDone = submit(
    answer(variantStarted.data, variantId, '2', now + 1000).data,
    clock(now + 2000),
    dayOf,
  )
  const freshRecord = variantDone.data.evidence!.at(-1)!
  expect(freshRecord).toMatchObject({ result: 'match', conditions: 'exam', help: { revealed: false } })
  // The old reveal was on the original prompt, not the fresh variant's task.
  expect(freshRecord.task).not.toBe(baseTask)
  expect(stepProgress(variantDone.data.evidence!, now + 5000).get('algebra')?.level).toBe('independent')
})

test('starting a sitting chooses a fresh variant when the original answer was already seen', () => {
  const data = baseSubject()
  const baseTask = evidenceTaskId(beatTaskKey(algebra, 0, 0, 'Find the residual for x = 2.'))
  const seenSubject: Subject = {
    ...data,
    evidence: [evidenceFor(data, baseTask, { result: 'revealed', keyed: false })],
  }
  const started = startSitting(seenSubject, clock())
  const picked = started.data.sitting!.itemIds
  const variant = itemId(seenSubject, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 1)
  expect(picked).toContain(variant)
  expect(picked).not.toContain(itemId(seenSubject, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0))
})

// ---- Help gate ----

test('sittingAllows refuses every help kind except the reference-parity sheet, by exhaustive list', () => {
  // The exhaustive Record in learning/sitting.ts makes any new kind without a refusal a
  // compile error; this runtime loop exercises every listed kind too.
  const data = baseSubject()
  const started = startSitting(data, clock(), {
    itemIds: [itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)],
  }).data
  for (const kind of sittingHelpKinds) {
    if (kind === 'lookup' || kind === 'local-answer' || kind === 'reference') {
      expect(sittingAllows(started, kind, { entryId: 'b-sheet' })).toEqual({ allowed: true })
      expect(sittingAllows(started, kind, { entryId: 'b-other' })).toMatchObject({ allowed: false })
      expect(sittingAllows(started, kind)).toMatchObject({ allowed: false })
    } else {
      expect(sittingAllows(started, kind)).toMatchObject({ allowed: false })
    }
  }
})

test('every help path is unreachable in a sitting; abandoning keeps the work', () => {
  let data = baseSubject()
  data = addModule(data, createActivityModule('beat-2', geometry, 11, [], 'agent', 'geometry', 1))
  data = addChatMessage(data, 'beat-mod', { from: 'teacher', text: 'Original answer: 1', spoiler: 'Held answer: 1', at: 20 }).data
  data = addModuleNote(data, 'beat-mod', {
    id: 'note-1',
    text: 'Hint',
    spoiler: 'Held hint',
    createdAt: 21,
  })
  data = setModuleIntro(data, 'beat-mod', { text: 'Intro', spoiler: 'Held intro' })
  const sittingItem = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [sittingItem] })
  let live = answer(started.data, sittingItem, '1', now + 1000).data
  live = flag(live, sittingItem, true, now + 1500).data
  const before = JSON.stringify(live)
  const at = { thread: 'first', board: 0, step: 0 }
  const check = (label: string, result: Subject | undefined) => {
    if (result !== undefined) expect(result, label).toEqual(live)
  }

  // Hint / walkthrough / visual help recording.
  check('noteHelp hint', noteHelp(live, at, 'hint'))
  check('noteHelp walkthrough', noteHelp(live, at, 'walkthrough'))
  check('noteHelp visual', noteHelp(live, at, 'visual'))
  check('noteHelp reference', noteHelp(live, at, 'reference', { block: beatBlockKey(0, 0) }))
  check('recordStep', recordStep(live, at, 'match', true, clock()))
  check(
    'recordBeatEvidence',
    recordBeatEvidence(
      live,
      at,
      {
        taskKey: beatTaskKey(algebra, 0, 0, 'Find the residual for x = 2.'),
        result: 'match',
        keyed: true,
        help: { hint: 0, walkthrough: false, visual: false, revealed: false },
        beatComplete: false,
      },
      clock(),
    ),
  )
  check('parkStep', parkStep(live, at, { reason: 'Later', returnBy: '2026-12-20' }, clock()).data)

  // Beat-local hint, walkthrough and fresh-variant serving functions.
  const block = algebra.stages[0]!.blocks[0] as Extract<Beat['stages'][number]['blocks'][number], { kind: 'checkpoint' }>
  const key = beatBlockKey(0, 0)
  const hintRefusal = nextBeatHint({ stage: 0 }, key, 0, 1, false, live)
  expect(hintRefusal.patch).toBeUndefined()
  expect(hintRefusal.reason).toMatch(/sitting/i)
  const milestoneRefusal = nextMilestoneHint({ stage: 0 }, key + ':v0:m0', 0, 1, false, live)
  expect(milestoneRefusal.patch).toBeUndefined()
  expect(milestoneRefusal.reason).toMatch(/sitting/i)
  const variantRefusal = freshBeatVariant(block, { stage: 0, completed: { [key]: 'assisted' } }, key, 0, live)
  expect(variantRefusal.patch).toBeUndefined()
  expect(variantRefusal.reason).toMatch(/sitting/i)

  // Answer reveal through chat spoilers, intro spoilers, note spoilers and workspace work edits.
  for (const [label, result] of [
    ['revealChatSpoiler', revealChatSpoiler(live, 'beat-mod', 0)],
    ['revealModuleIntroSpoiler', revealModuleIntroSpoiler(live, 'beat-mod')],
    ['revealModuleNoteSpoiler', revealModuleNoteSpoiler(live, 'beat-mod', 'note-1')],
  ] as const) {
    expect(result.reason, label).toMatch(/sitting/i)
    expect(result.data, label).toEqual(live)
  }
  check('updateModuleWork', updateModuleWork(live, 'beat-mod', { ...blankWork, shown: true }))
  const chatRefusal = addChatMessage(live, 'beat-mod', { from: 'learner', text: 'help?', at: now })
  expect(chatRefusal.reason).toMatch(/sitting/i)
  expect(chatRefusal.data).toEqual(live)

  // Bank lookups, local answers, /f and ⌘K bank results.
  expect(localAnswer('what is Variance?', live.bank ?? [], live).reason).toMatch(/sitting/i)
  expect(localAnswer('what is Variance?', live.bank ?? [], live).match).toBeUndefined()
  // The parity sheet entry is the one allowed lookup.
  expect(localAnswer('what is MSE?', live.bank ?? [], live).match?.entry.id).toBe('b-sheet')
  expect(localAnswerFor(live, 'what is Variance?').reason).toMatch(/sitting/i)
  expect(localAnswerFor(live, 'what is MSE?').match?.entry.id).toBe('b-sheet')
  expect(bankLookupItems(live.bank ?? [], '', live).entries.map((e) => e.id)).toEqual(['b-sheet'])
  expect(bankLookupItems(live.bank ?? [], 'Variance', live)).toMatchObject({ entries: [], reason: expect.stringMatching(/sitting/i) })
  expect(subjectBankLookupItems(live, '').entries.map((e) => e.id)).toEqual(['b-sheet'])
  expect(startDrill(live.bank ?? [], live)).toMatchObject({ entries: [], reason: expect.stringMatching(/sitting/i) })
  expect(recordDrillOutcome(live, 'b-sheet', 'correct', clock()).reason).toMatch(/sitting/i)
  const opened = openBankModule(live, now, true)
  expect(opened.reason).toMatch(/sitting/i)
  expect(opened.data).toEqual(live)

  // Review and teacher paths are unavailable too.
  const reviewItem = {
    id: 'review-1',
    ref: { kind: 'checkpoint' as const, thread: 'first', board: 0, block: key },
    title: 'Find the residual for x = 2.',
    kind: 'recall' as const,
    due: day,
    overdue: 0,
    step: 0,
  }
  expect(reviewCheckpoint(live, reviewItem)).toBeUndefined()
  expect(
    recordReviewResult(
      live,
      reviewItem,
      { kind: 'checkpoint', result: 'match', keyed: true, help: { hint: 0, walkthrough: false, visual: false, revealed: false } },
      clock(),
    ).reason,
  ).toMatch(/sitting/i)
  const parsed = parseLesson(JSON.stringify({ text: 'Here is a hint.', move: 'continue' }))
  const share: Share = {
    ...lessonContext(live, 1),
    refs: [],
    id: live.id,
    install: 'local',
    model: 'gemini-4-neon-medium',
    revision: 1,
    check: 'hint',
    focus: JSON.stringify({ request: 'hint', submission: 'exercise' }),
  }
  const turn = finishTurn(live, live, parsed, share, clock())
  expect(turn.data).toEqual(live)
  expect(turn.reason).toMatch(/sitting/i)
  const workspaceTurn = applyWorkspaceTurn(live, parsed, share, clock())
  expect(workspaceTurn.data).toEqual(live)
  expect(workspaceTurn.spawned).toEqual([])
  expect(workspaceTurn.reason).toMatch(/sitting/i)

  // Mixed set is also a desk activity: it refuses or does not include work? The gate on
  // help still covers the card; the sitting itself remains untouched.
  expect(buildMixedSet(live, { size: 6, minTopics: 3, seed: 1, day, dayOf }).reason).toBe('Mixed practice is off during a sitting.')

  // Nothing above changed the subject.
  expect(JSON.parse(JSON.stringify(live))).toEqual(JSON.parse(before))

  // Abandoning keeps the answer and flag, marks incomplete, and records no evidence.
  const abandoned = abandon(live, clock(now + 5000))
  expect(abandoned.data.sitting).toMatchObject({
    status: 'incomplete',
    answers: { [sittingItem]: { input: '1', at: now + 1000 } },
    flags: [sittingItem],
  })
  expect(abandoned.data.evidence ?? []).toEqual(live.evidence ?? [])
})

// ---- After the sitting ----

test('blind review re-asks flagged items without exposing the key, then compares both answers', () => {
  const data = baseSubject()
  const baseId = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const areaId = itemId(data, (i) => i.stem === 'Compute the area.')
  const started = startSitting(data, clock(), { itemIds: [baseId, areaId] })
  let live = answer(started.data, baseId, '1', now + 1000).data
  live = answer(live, areaId, '5', now + 2000).data
  live = flag(live, areaId, true, now + 2500).data
  const submitted = submit(live, clock(now + 3000), dayOf).data
  const evidenceBefore = submitted.evidence

  // Only the flagged item appears, and its key is not in the projected item.
  const queue = blindReviewItems(submitted)
  expect(queue).toHaveLength(1)
  expect(queue[0]).toMatchObject({ id: areaId, stem: 'Compute the area.', flagged: true })
  expect('key' in queue[0]!).toBe(false)
  expect(JSON.stringify(queue)).not.toContain('"key"')

  // Re-answering stores the second pass, still without verdict or key.
  const questioned = answerBlindReview(submitted, areaId, '4', clock(now + 4000))
  expect(questioned.reason).toBeUndefined()
  expect(questioned.data.sitting?.blind?.[areaId]).toMatchObject({ input: '4', at: now + 4000 })
  expect(questioned.data.evidence).toEqual(evidenceBefore)
  // Non-flagged items are refused.
  expect(answerBlindReview(submitted, baseId, '1', clock()).reason).toMatch(/flagged/i)

  const compared = compareBlindReview(questioned.data)
  expect(compared).toEqual([
    expect.objectContaining({
      itemId: areaId,
      first: '5',
      second: '4',
      key: '4',
      firstCorrect: false,
      secondCorrect: true,
      changed: true,
      improved: true,
    }),
  ])
  expect(questioned.data.evidence).toEqual(evidenceBefore)
})

test('tagging misses records only the closed type and cause and rejects non-misses', () => {
  const data = baseSubject()
  const baseId = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const areaId = itemId(data, (i) => i.stem === 'Compute the area.')
  const started = startSitting(data, clock(), { itemIds: [baseId, areaId] })
  let live = answer(started.data, baseId, '1', now + 1000).data
  live = answer(live, areaId, '5', now + 2000).data
  const submitted = submit(live, clock(now + 3000), dayOf).data

  const tagged = tagMiss(submitted, areaId, 'slip', clock(now + 4000))
  expect(tagged.reason).toBeUndefined()
  expect(tagged.data.sitting?.misses).toEqual([
    { itemId: areaId, type: 'numeric', cause: 'slip', at: now + 4000, day },
  ])
  expect(tagged.data.evidence).toEqual(submitted.evidence)
  // Re-tagging replaces the one tag for that miss.
  const again = tagMiss(tagged.data, areaId, 'method-choice', clock(now + 5000)).data
  expect(again.sitting?.misses).toHaveLength(1)
  expect(again.sitting?.misses?.[0]).toMatchObject({ cause: 'method-choice' })
  // A correct item is not a miss.
  expect(tagMiss(submitted, baseId, 'misread', clock()).reason).toMatch(/miss/i)
  // Only the closed set is accepted by the sitting schema; a malformed stored record degrades
  // to absent rather than blocking the subject from opening.
  const badRun = {
    ...submitted.sitting!,
    misses: [{ itemId: areaId, type: 'numeric', cause: 'boredom', at: 1, day }],
  }
  expect(sittingRun.safeParse(badRun).success).toBe(false)
  expect(subject.safeParse({ ...submitted, sitting: badRun }).success).toBe(false)
  const loaded = parseSubjectForLoad({ ...submitted, sitting: badRun })
  expect(loaded.data.sitting).toBeUndefined()
  expect(loaded.quarantined?.sitting).toEqual(badRun)
})

test('the three-question wrapper adjusts the plan through the review ladder and never writes evidence', () => {
  const data = baseSubject()
  const baseId = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [baseId] })
  const submitted = submit(answer(started.data, baseId, '1', now + 1000).data, clock(now + 2000), dayOf).data
  const evidenceBefore = submitted.evidence

  expect(wrapperQuestions.map((q) => q.id)).toEqual(['pace', 'focus', 'when'])
  expect(wrapperQuestions).toHaveLength(3)
  expect(wrapperQuestions[1]!.options.map((o) => o.value)).toEqual([
    'misread',
    'method-choice',
    'slip',
    'timing',
    'content-gap',
    'none',
  ])

  const answers = { pace: 'ran-out' as const, focus: 'method-choice' as const, when: 'in-three-days' as const }
  const applied = applyWrapper(submitted, answers, clock(now + 3000))
  expect(applied.reason).toBeUndefined()
  expect(applied.plan).toEqual({ nextReview: '2026-12-17', focus: 'method-choice', timedPractice: true })
  expect(applied.data.sitting?.wrapper).toEqual(answers)
  expect(applied.data.evidence).toEqual(evidenceBefore)
  // Applying again is allowed and replaces the wrapper answer only.
  const tomorrow = applyWrapper(applied.data, { pace: 'steady', focus: 'none', when: 'tomorrow' }, clock(now + 4000))
  expect(tomorrow.plan).toEqual({ nextReview: '2026-12-15', timedPractice: false })
  // A sitting that is still active has no wrapper yet.
  expect(sittingMissReview(submitted)).toEqual({
    sitting: submitted.sitting!.id,
    misses: [],
  })
  const withMiss = tagMiss(submitted, baseId, 'timing', clock(now + 5000)).data
  // Base item was right, so it is not a miss; use a real miss fixture for the hook.
  expect(withMiss.sitting?.misses).toBeUndefined()
})

test('the batched miss-review hook is typed data and sends nothing', () => {
  const data = baseSubject()
  const baseId = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [baseId] })
  const submitted = submit(answer(started.data, baseId, '9', now + 1000).data, clock(now + 2000), dayOf).data
  const tagged = tagMiss(submitted, baseId, 'content-gap', clock(now + 3000)).data
  expect(sittingMissReview(tagged)).toMatchObject({
    sitting: tagged.sitting!.id,
    misses: [
      {
        itemId: baseId,
        stem: 'Find the residual for x = 2.',
        input: '9',
        key: '1',
        type: 'symbolic',
        cause: 'content-gap',
      },
    ],
  })
  expect(tagged.evidence).toEqual(submitted.evidence)
})


// ---- Review corrections ----

test('startSitting refuses while a teacher turn or chat is in flight, then shelves every open card while app desk state stays usable', () => {
  let data = baseSubject()
  data = addModule(data, createActivityModule('beat-2', geometry, 11, [], 'agent', 'geometry', 1))
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const busy = startSitting(data, clock(), { itemIds: [id], busy: true })
  expect(busy.reason).toBe("Wait for the teacher's reply first.")
  expect(activeSitting(busy.data)).toBeUndefined()
  expect(ensureWorkspace(busy.data).modules.filter((m) => m.open && !m.minimized).length).toBeGreaterThan(0)

  const started = startSitting(data, clock(), { itemIds: [id] })
  expect(started.reason).toBeUndefined()
  // Every open card was shelved at the start.
  expect(ensureWorkspace(started.data).modules.every((m) => !m.open || m.minimized)).toBe(true)
  // Desk operations still work during the sitting.
  const opened = openModule(started.data, 'beat-mod')
  expect(ensureWorkspace(opened).modules.find((m) => m.id === 'beat-mod')).toMatchObject({ open: true })
  expect(ensureWorkspace(opened).modules.find((m) => m.id === 'beat-mod')?.minimized).toBeUndefined()
  const focused = focusModule(opened, 'beat-mod')
  expect(ensureWorkspace(focused).focused).toBe('beat-mod')
  const tucked = minimizeModule(focused, 'beat-mod')
  expect(ensureWorkspace(tucked).modules.find((m) => m.id === 'beat-mod')?.minimized).toBe(true)
  const closed = closeModule(opened, 'beat-mod')
  expect(ensureWorkspace(closed).modules.find((m) => m.id === 'beat-mod')?.open).toBe(false)

  // Non-help work still updates; a Beat help write is refused at the workspace gate.
  const mod = ensureWorkspace(started.data).modules.find((m) => m.id === 'beat-mod')!
  if (mod.kind !== 'activity') throw new Error('expected activity module')
  const typed = updateModuleWork(started.data, 'beat-mod', {
    ...mod.work,
    beat: { stage: 0, inputs: { '0:0': '1' } },
  })
  expect(typed).not.toEqual(started.data)
  const hinted = updateModuleWork(started.data, 'beat-mod', {
    ...mod.work,
    beat: { stage: 0, hints: { '0:0': 1 } },
  })
  expect(hinted).toEqual(started.data)

  // Submitting and abandoning are never gated.
  const answered = answer(started.data, id, '1', now + 1000)
  expect(answered.reason).toBeUndefined()
  expect(submit(answered.data, clock(now + 2000), dayOf).reason).toBeUndefined()
  expect(abandon(answered.data, clock(now + 2000)).reason).toBeUndefined()
})

test('startSitting clamps to 200 items and refuses an explicit list over the cap', () => {
  const entries = Array.from({ length: 250 }, (_, i) =>
    bankEntry.parse({
      ...formula,
      id: 'b-' + i,
      title: 'Fact ' + i,
      body: 'Fact body ' + i,
    }),
  )
  const data: Subject = { ...baseSubject(), bank: entries, sheet: { entryIds: ['b-0'], updatedAt: 1 } }
  const started = startSitting(data, clock())
  expect(started.reason).toBeUndefined()
  expect(started.data.sitting?.itemIds).toHaveLength(200)
  expect(subject.safeParse(started.data).success).toBe(true)
  const all = subjectItems(data)
  const explicit = startSitting(data, clock(), { itemIds: all.slice(0, 201).map((item) => item.id) })
  expect(explicit.reason).toMatch(/at most 200/)
  expect(activeSitting(explicit.data)).toBeUndefined()
  const sized = startSitting(data, clock(), { size: 250 })
  expect(sized.data.sitting?.itemIds).toHaveLength(200)
  // The cap reads the raw list before de-duplication.
  const repeated = Array.from({ length: 201 }, () => all[0]!.id)
  const rawOver = startSitting(data, clock(), { itemIds: repeated })
  expect(rawOver.reason).toMatch(/at most 200/)
  expect(activeSitting(rawOver.data)).toBeUndefined()
})

test('submit uses the answer’s own time for both at and day across midnight', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const startAt = Date.UTC(2026, 11, 14, 23, 50)
  const answerAt = Date.UTC(2026, 11, 14, 23, 59)
  const started = startSitting(data, clock(startAt, '2026-12-14'), { itemIds: [id] })
  const answered = answer(started.data, id, '1', answerAt)
  expect(answered.reason).toBeUndefined()
  const done = submit(answered.data, clock(Date.UTC(2026, 11, 15, 0, 5), '2026-12-15'), dayOf)
  expect(done.reason).toBeUndefined()
  const record = done.data.evidence!.at(-1)!
  expect(record.at).toBe(answerAt)
  expect(record.day).toBe('2026-12-14')
  expect(record.day).toBe(dayOf(record.at))
})

test('submit refuses to judge an item whose prompt or key changed after the sitting started', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [id] })
  const answered = answer(started.data, id, '1', now + 1000)
  const changedTool: Beat = {
    ...algebra,
    stages: algebra.stages.map((stage, si) =>
      si === 0
        ? {
            ...stage,
            blocks: stage.blocks.map((block, bi) =>
              bi === 0 && block.kind === 'checkpoint' ? { ...block, answerExpr: '9' } : block,
            ),
          }
        : stage,
    ),
  }
  const changed: Subject = {
    ...answered.data,
    threads: answered.data.threads.map((thread) =>
      thread.id === answered.data.active
        ? {
            ...thread,
            entries: thread.entries.map((entry, i) => (i === 0 ? { ...entry, tool: changedTool } : entry)),
          }
        : thread,
    ),
  }
  const done = submit(changed, clock(now + 2000), dayOf)
  expect(done.reason).toBeUndefined()
  expect(done.data.sitting?.results?.[id]).toMatchObject({ changed: true, judged: false, answered: true })
  expect(done.data.evidence ?? []).toEqual(changed.evidence ?? [])
  expect(subject.safeParse(done.data).success).toBe(true)
})

test('the served snapshot covers the whole checker spec, tolerance, form, choices and config included', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [id] })
  const answered = answer(started.data, id, '1', now + 1000).data
  const withCheckpoint = (
    patch: Record<string, unknown>,
  ): Subject => ({
    ...answered,
    threads: answered.threads.map((thread) =>
      thread.id === answered.active
        ? {
            ...thread,
            entries: thread.entries.map((entry, i) =>
              i === 0 && entry.tool?.kind === 'beat'
                ? {
                    ...entry,
                    tool: {
                      ...entry.tool,
                      stages: entry.tool.stages.map((stage, si) =>
                        si === 0
                          ? {
                              ...stage,
                              blocks: stage.blocks.map((block, bi) =>
                                bi === 0 && block.kind === 'checkpoint' ? { ...block, ...patch } : block,
                              ),
                            }
                          : stage,
                      ),
                    },
                  }
                : entry,
            ),
          }
        : thread,
    ),
  })
  for (const [label, patch] of [
    ['tolerance', { check: { value: 1, tolerance: 0.25 } }],
    ['form', { form: 'factored' }],
    ['choices', { traps: [{ expr: '0', cue: 'The fitted value.' }] }],
    ['checker config', { hints: ['Check the sign.'] }],
    ['checker property', { check: { property: { kind: 'orthogonal', vector: [1, 0] } } }],
  ] as const) {
    const changed = withCheckpoint(patch)
    expect(subject.safeParse(changed).success, label).toBe(true)
    const done = submit(changed, clock(now + 2000), dayOf)
    expect(done.data.sitting?.results?.[id], label).toMatchObject({ changed: true, judged: false, answered: true })
    expect(done.data.evidence ?? [], label).toEqual(changed.evidence ?? [])
  }
})

test('a missing served snapshot for an item counts as changed', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [id] })
  const answered = answer(started.data, id, '1', now + 1000).data
  for (const served of [undefined, {}]) {
    const done = submit(
      { ...answered, sitting: { ...answered.sitting!, ...(served === undefined ? { served: undefined } : { served }) } },
      clock(now + 2000),
      dayOf,
    )
    expect(done.data.sitting?.results?.[id]).toMatchObject({ changed: true, judged: false, answered: true })
    expect(done.data.evidence ?? []).toEqual(data.evidence ?? [])
  }
})

test('a partial served map parses cleanly and submit marks the missing snapshot item changed', () => {
  const data = baseSubject()
  const baseId = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const areaId = itemId(data, (i) => i.stem === 'Compute the area.')
  const started = startSitting(data, clock(), { itemIds: [baseId, areaId] })
  let live = answer(started.data, baseId, '1', now + 1000).data
  live = answer(live, areaId, '5', now + 2000).data
  const partial: Subject = {
    ...live,
    sitting: { ...live.sitting!, served: { [baseId]: live.sitting!.served![baseId]! } },
  }
  expect(sittingRun.safeParse(partial.sitting).success).toBe(true)
  const parsed = subject.parse(partial)
  expect(parsed.sitting?.served).toEqual({ [baseId]: live.sitting!.served![baseId]! })
  const done = submit(parsed, clock(now + 3000), dayOf)
  expect(done.reason).toBeUndefined()
  expect(done.data.sitting?.results?.[baseId]).toMatchObject({ judged: true, correct: true })
  expect(done.data.sitting?.results?.[areaId]).toMatchObject({
    changed: true,
    judged: false,
    answered: true,
  })
  expect(done.data.evidence ?? []).toHaveLength(1)
})

test('a previously revealed item left blank keeps seen true in its sitting result', () => {
  const data = baseSubject()
  const task = evidenceTaskId(beatTaskKey(algebra, 0, 0, 'Find the residual for x = 2.'))
  const seenSubject: Subject = {
    ...data,
    evidence: [evidenceFor(data, task, { result: 'revealed', keyed: false })],
  }
  const baseId = itemId(seenSubject, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(seenSubject, clock(), { itemIds: [baseId] })
  const done = submit(started.data, clock(now + 2000), dayOf)
  expect(done.reason).toBeUndefined()
  expect(done.data.sitting?.results?.[baseId]).toMatchObject({
    answered: false,
    judged: false,
    seen: true,
  })
  expect(done.data.evidence ?? []).toEqual(seenSubject.evidence ?? [])
})

test('an earlier miss in the same sitting prevents retention on a later variant', () => {
  const base = baseSubject()
  const twoVariant: Beat = {
    ...algebra,
    stages: algebra.stages.map((stage, si) =>
      si === 0
        ? {
            ...stage,
            blocks: stage.blocks.map((block, bi) =>
              bi === 0 && block.kind === 'checkpoint'
                ? {
                    ...block,
                    variants: [
                      ...(block.variants ?? []),
                      { prompt: 'Find the residual for x = 4.', answerExpr: '3', why: '8 - 5 = 3.' },
                    ],
                  }
                : block,
            ),
          }
        : stage,
    ),
  }
  const data: Subject = {
    ...base,
    threads: base.threads.map((thread, ti) =>
      ti === 0
        ? {
            ...thread,
            entries: thread.entries.map((entry, ei) =>
              ei === 0 && entry.tool?.kind === 'beat' ? { ...entry, tool: twoVariant } : entry,
            ),
          }
        : thread,
    ),
  }
  const task = evidenceTaskId(beatTaskKey(twoVariant, 0, 0, 'Find the residual for x = 2.'))
  const priorAt = now - 8 * 86_400_000
  const withPrior: Subject = {
    ...data,
    evidence: [evidenceFor(data, task, { at: priorAt, day: dayOf(priorAt), result: 'match', keyed: true })],
  }
  const variant1 = itemId(withPrior, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 1)
  const variant2 = itemId(withPrior, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 2)
  const started = startSitting(withPrior, clock(), { itemIds: [variant1, variant2] })
  expect(started.reason).toBeUndefined()
  let live = answer(started.data, variant1, '0', now + 1000).data
  live = answer(live, variant2, '3', now + 2000).data
  const done = submit(live, clock(now + 3000), dayOf)
  expect(done.reason).toBeUndefined()
  expect(done.data.sitting?.results?.[variant1]).toMatchObject({ judged: true, correct: false })
  expect(done.data.sitting?.results?.[variant2]).toMatchObject({ judged: true, correct: true })
  const records = done.data.evidence ?? []
  // One prior record plus the miss and the later variant match from this sitting.
  expect(records).toHaveLength(3)
  expect(records[1]).toMatchObject({ result: 'mismatch', conditions: 'exam' })
  expect(records[2]).toMatchObject({ result: 'match', keyed: true, conditions: 'exam' })
  expect(records[2]!.retention).toBeUndefined()
})

test('a reply already in flight when a sitting starts leaves the subject and sitting untouched', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [id] }).data
  const before = JSON.stringify(started)
  const reply = parseLesson(JSON.stringify({ text: 'Here is a hint.', move: 'continue' }))
  const share: Share = {
    ...lessonContext(data, 1),
    refs: [],
    id: data.id,
    install: 'local',
    model: 'gemini-4-neon-medium',
    revision: 1,
    check: 'hint',
    focus: JSON.stringify({ request: 'hint', submission: 'exercise' }),
  }
  const turn = finishTurn(data, started, reply, share, clock(now + 500))
  expect(turn.reason).toMatch(/sitting/i)
  expect(turn.data).toEqual(started)
  expect(turn.saved).toEqual([])
  const modId = ensureWorkspace(started).modules[0]!.id
  const chat = addChatMessage(started, modId, { from: 'teacher', text: 'A late chat answer.', at: now + 600 })
  expect(chat.reason).toMatch(/sitting/i)
  expect(chat.data).toEqual(started)
  expect(JSON.stringify(started)).toBe(before)
})

test('exam-conditions evidence is ordinary for progress, ladder, retention, brief and rollups', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const answerAt = now + 1000
  const started = startSitting(data, clock(), { itemIds: [id] })
  const done = submit(answer(started.data, id, '1', answerAt).data, clock(now + 2000), dayOf)
  const record = done.data.evidence!.at(-1)!
  expect(record).toMatchObject({ conditions: 'exam', result: 'match', keyed: true })
  const records = done.data.evidence!

  // Progress.
  expect(stepProgress(records, now + 3000).get('algebra')?.level).toBe('independent')

  // Review ladder: first success is due tomorrow, exactly like ordinary evidence.
  const candidate = reviewCandidates(done.data).find(
    (c) => c.ref.kind === 'checkpoint' && c.ref.board === 0,
  )!
  const tomorrow = addDays(record.day, reviewLadder[0]!)
  const plan = planReview([candidate], records, undefined, tomorrow, now + 2 * 86_400_000, dayOf)
  expect(plan.items[0]?.due).toBe(tomorrow)
  expect(plan.items[0]?.step).toBe(0)

  // Retention anchors on the exam match like any keyed success.
  expect(earnsRetention(candidate, records, answerAt + 7 * 86_400_000, 1)).toBe(true)

  // The brief labels it for a future UI.
  const brief = JSON.parse(learnerBrief(done.data, undefined, now + 3000, day, 'lesson'))
  expect(brief.recent.at(-1)).toMatchObject({ result: 'match', conditions: 'exam' })

  // Rollups carry conditions through the newest record and the independent pair.
  const rollup = rollupEvidence(records, now + 3000)
  const topic = rollup.topics['algebra']!
  expect(topic.level).toBe('independent')
  expect(topic.last?.conditions).toBe('exam')
  expect(topic.independent[0]?.conditions).toBe('exam')
})

test('submit sets retention on the record when a clean fresh-variant match has earned it', () => {
  const data = baseSubject()
  const task = evidenceTaskId(beatTaskKey(algebra, 0, 0, 'Find the residual for x = 2.'))
  const priorAt = now - 8 * 86_400_000
  const withPrior: Subject = {
    ...data,
    evidence: [evidenceFor(data, task, { at: priorAt, day: dayOf(priorAt), result: 'match', keyed: true })],
  }
  const variantId = itemId(withPrior, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 1)
  const started = startSitting(withPrior, clock(), { itemIds: [variantId] })
  const done = submit(
    answer(started.data, variantId, '2', now + 1000).data,
    clock(now + 2000),
    dayOf,
  )
  const record = done.data.evidence!.at(-1)!
  expect(record).toMatchObject({ result: 'match', keyed: true, conditions: 'exam' })
  expect(record.retention).toBe(true)

  // The original prompt is not a fresh variant, so it never claims retention.
  const baseId = itemId(withPrior, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const originalStarted = startSitting(withPrior, clock(), { itemIds: [baseId] })
  const originalDone = submit(
    answer(originalStarted.data, baseId, '1', now + 1000).data,
    clock(now + 2000),
    dayOf,
  )
  expect(originalDone.data.evidence!.at(-1)!.retention).toBeUndefined()
})

test('subjects without exam evidence produce byte-identical briefs', () => {
  const data = baseSubject()
  const task = evidenceTaskId(beatTaskKey(algebra, 0, 0, 'Find the residual for x = 2.'))
  const ordinary: Subject = { ...data, evidence: [evidenceFor(data, task)] }
  const id = itemId(ordinary, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const withExamState: Subject = {
    ...ordinary,
    contract: { exam: { date: '2026-12-20' } },
    sitting: {
      id: 'sit-past',
      startedAt: now - 1000,
      day,
      status: 'incomplete',
      endedAt: now,
      timing: { mode: 'untimed' },
      clockVisible: false,
      itemIds: [id],
      served: { [id]: '0123456789abcdef' },
    },
  }
  for (const mode of ['lesson', 'check'] as const) {
    expect(learnerBrief(withExamState, undefined, now, day, mode)).toBe(
      learnerBrief(ordinary, undefined, now, day, mode),
    )
  }
})

test('saveSheet and every bank mutation freeze during a sitting with a reason', () => {
  const unverified: BankEntry = bankEntry.parse({
    ...formula,
    id: 'b-un',
    title: 'Suggested',
    body: 'Suggested = 1',
    status: 'unverified',
    by: 'teacher',
  })
  const data: Subject = { ...baseSubject(), bank: [...(baseSubject().bank ?? []), unverified] }
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const live = startSitting(data, clock(), { itemIds: [id] }).data
  const candidate = {
    kind: 'formula' as const,
    title: 'New fact',
    body: 'New = 1',
    source: { kind: 'learner' as const, label: 'Typed it in' },
    by: 'learner' as const,
  }
  const results = [
    saveSheet(live, ['b-sheet'], clock()),
    addBankEntry(live, candidate, clock(), true),
    confirmBankEntry(live, 'b-un', clock()),
    editBankEntry(live, 'b-sheet', { title: 'Changed' }, clock()),
    pinBankEntry(live, 'b-sheet'),
    removeBankEntry(live, 'b-sheet'),
  ]
  for (const result of results) {
    expect(result.reason, JSON.stringify(result)).toMatch(/sitting/i)
    expect(result.data).toEqual(live)
  }
  const proposed = proposeBankEntries(live, [candidate], clock())
  expect(proposed.added).toBe(0)
  expect(proposed.reason).toMatch(/sitting/i)
  expect(proposed.data).toEqual(live)
  expect(recordDrillOutcome(live, 'b-sheet', 'correct', clock()).reason).toMatch(/sitting/i)
})

test('flag refuses after time is up', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), {
    itemIds: [id],
    timing: { mode: 'timed', minutes: 1 },
  })
  const before = flag(started.data, id, true, now + 59_000)
  expect(before.reason).toBeUndefined()
  const after = flag(before.data, id, false, now + 60_000)
  expect(after.reason).toMatch(/time is up/i)
  expect(after.data).toEqual(before.data)
})

test('recordConfusion refuses during an active sitting', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const live = startSitting(data, clock(), { itemIds: [id] }).data
  const result = recordConfusion(live, { itemId: id, picked: 'a', correct: 'b' }, clock())
  expect(result.reason).toMatch(/sitting/i)
  expect(result.data).toEqual(live)
})

test('applyModuleUpdate refuses during a sitting and never reports updated when nothing changed', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const live = startSitting(data, clock(), { itemIds: [id] }).data
  const refused = applyModuleUpdate(live, { moduleId: 'beat-mod', title: 'Changed' })
  expect(refused.updated).toBe(false)
  expect(refused.reason).toMatch(/sitting/i)
  expect(refused.data).toEqual(live)
  const noop = applyModuleUpdate(data, { moduleId: 'beat-mod', title: algebra.title })
  expect(noop.updated).toBe(false)
})

test('the subject schema bounds and checks every sitting record, and load recovery omits only an impossible exam date', () => {
  const data = baseSubject()
  const id = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [id] })
  const answered = answer(started.data, id, '1', now + 1000).data
  const done = submit(answered, clock(now + 2000), dayOf)
  const run = done.data.sitting!
  const result = run.results![id]!
  const bad = (patch: Partial<typeof run>) => sittingRun.safeParse({ ...run, ...patch }).success
  expect(subject.safeParse(done.data).success).toBe(true)
  expect(sittingRun.safeParse(run).success).toBe(true)
  expect(bad({ answers: { ...(run.answers ?? {}), bogus: { input: 'x', at: 1 } } })).toBe(false)
  expect(bad({ results: { ...(run.results ?? {}), bogus: { ...result, itemId: 'bogus' } } })).toBe(false)
  expect(bad({ results: { [id]: { ...result, itemId: 'not-' + id } } })).toBe(false)
  expect(bad({ blind: { bogus: { input: 'x', at: 1 } } })).toBe(false)
  expect(bad({ flags: [id, id] })).toBe(false)
  expect(bad({ flags: ['bogus'] })).toBe(false)
  expect(
    bad({
      misses: [
        { itemId: id, type: 'symbolic', cause: 'slip', at: 1, day },
        { itemId: id, type: 'symbolic', cause: 'timing', at: 2, day },
      ],
    }),
  ).toBe(false)
  expect(bad({ served: { bogus: '0123456789abcdef' } })).toBe(false)
  // A partial served map is valid on reload; submit refuses only the missing items as changed.
  expect(bad({ served: {} })).toBe(true)
  expect(bad({ served: undefined })).toBe(true)

  for (const date of ['2026-02-30', '2026-13-99', '2026-02-29', 'not-a-date']) {
    const raw = { ...baseSubject(), contract: { exam: { sheet: 'one side', calculator: true, date } } }
    expect(subject.safeParse(raw).success, date).toBe(false)
    const parsed = parseSubjectForLoad(raw)
    expect(parsed.data.contract?.exam?.date, date).toBeUndefined()
    expect(parsed.data.contract?.exam, date).toEqual({ sheet: 'one side', calculator: true })
  }
  expect(subject.safeParse({ ...baseSubject(), contract: { exam: { date: '2024-02-29' } } }).success).toBe(true)
})

test('parseSubjectForLoad opens a course with a corrupt sitting and quarantines the payload', () => {
  const data = baseSubject()
  const raw = {
    ...data,
    sitting: { status: 'active' },
    discrimination: [{ bogus: true }],
  }
  expect(subject.safeParse(raw).success).toBe(false)
  const loaded = parseSubjectForLoad(raw)
  expect(loaded.data.sitting).toBeUndefined()
  expect(loaded.data.discrimination).toEqual([])
  expect(loaded.data.id).toBe(data.id)
  expect(activeSitting(loaded.data)).toBeUndefined()
  expect(loaded.quarantined).toEqual({ sitting: { status: 'active' } })
  // A clean subject takes the fast path, and unrelated corruption still throws.
  expect(parseSubjectForLoad(data).quarantined).toBeUndefined()
  expect(() => parseSubjectForLoad({ ...data, name: '' })).toThrow()
})
