import { expect, test } from 'vitest'
import {
  abandon,
  activeSitting,
  addChatMessage,
  addModuleNote,
  answer,
  answerBlindReview,
  applyWrapper,
  applyWorkspaceTurn,
  bankLookupItems,
  blindReviewItems,
  beatBlockKey,
  beatTaskKey,
  buildMixedSet,
  checkItem,
  compareBlindReview,
  createActivityModule,
  addModule,
  evidenceTaskId,
  finishTurn,
  flag,
  freshBeatVariant,
  lessonContext,
  localAnswer,
  localAnswerFor,
  localEntry,
  newSubject,
  nextBeatHint,
  nextMilestoneHint,
  noteHelp,
  openBankModule,
  parkStep,
  parseLesson,
  recordBeatEvidence,
  recordDrillOutcome,
  recordReviewResult,
  recordStep,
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
  subject,
  type BankEntry,
  type Beat,
  type EvidenceRecord,
  type Share,
  type Subject,
} from '../src/contracts'
import { stepProgress } from '../src/learning'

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
  expect(subject.parse(JSON.parse(JSON.stringify(old)))).toEqual(subject.parse(JSON.parse(JSON.stringify(old))))
  const noDate = baseSubject(false)
  expect(startSitting(noDate, clock()).reason).toMatch(/exam date/i)
  const noItems: Subject = {
    ...baseSubject(),
    bank: undefined,
    sheet: undefined,
    threads: [{ ...baseSubject().threads[0]!, entries: [localEntry()] }],
  }
  expect(startSitting(noItems, clock()).reason).toMatch(/needs at least one item/i)
  expect(subject.safeParse({ ...baseSubject(), contract: { exam: { date: 'not-a-date' } } }).success).toBe(false)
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
  live = flag(live, ids[1]!, true).data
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
  const submitted = submit(live, clock(now + 180_000))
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
  const blank = submit(second.data, clock(now + 360_000, '2026-12-15'))
  expect((blank.data.evidence ?? []).length).toBe(records.length)
  expect(blank.data.sitting?.results?.[baseId]).toMatchObject({ answered: false, judged: false })
})

test('a bank recall item records its sitting result without moving the path', () => {
  const data = baseSubject()
  const bankId = itemId(data, (i) => i.ref.kind === 'bank' && i.ref.entry === 'b-sheet')
  const started = startSitting(data, clock(), { itemIds: [bankId] })
  const done = submit(answer(started.data, bankId, 'MSE = SSE / (n - p)', now + 1000).data, clock(now + 2000))
  const record = done.data.evidence!.at(-1)!
  expect(record).toMatchObject({ result: 'match', conditions: 'exam', sitting: done.data.sitting!.id })
  expect(record.topicId).toBeUndefined()
  expect(stepProgress(done.data.evidence!, now + 3000).get('algebra')).toBeUndefined()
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
  )
  const seenRecord = baseDone.data.evidence!.at(-1)!
  expect(seenRecord).toMatchObject({ result: 'match', conditions: 'exam', help: { revealed: true } })
  expect(stepProgress(baseDone.data.evidence!, now + 5000).get('algebra')?.level).not.toBe('independent')

  const variantStarted = startSitting(seenSubject, clock(), { itemIds: [variantId] })
  const variantDone = submit(
    answer(variantStarted.data, variantId, '2', now + 1000).data,
    clock(now + 2000),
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
  data = addChatMessage(data, 'beat-mod', { from: 'teacher', text: 'Original answer: 1', spoiler: 'Held answer: 1', at: 20 })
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
  live = flag(live, sittingItem, true).data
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
  expect(nextBeatHint({ stage: 0 }, key, 0, 1, false, live)).toBeNull()
  expect(nextMilestoneHint({ stage: 0 }, key + ':v0:m0', 0, 1, false, live)).toBeNull()
  expect(freshBeatVariant(block, { stage: 0, completed: { [key]: 'assisted' } }, key, 0, live)).toBeNull()

  // Answer reveal through chat spoilers, intro spoilers, note spoilers and workspace work edits.
  check('revealChatSpoiler', revealChatSpoiler(live, 'beat-mod', 0))
  check('revealModuleIntroSpoiler', revealModuleIntroSpoiler(live, 'beat-mod'))
  check('revealModuleNoteSpoiler', revealModuleNoteSpoiler(live, 'beat-mod', 'note-1'))
  check('updateModuleWork', updateModuleWork(live, 'beat-mod', { ...blankWork, shown: true }))
  check('addChatMessage', addChatMessage(live, 'beat-mod', { from: 'learner', text: 'help?', at: now }))
  check('addModuleNote', addModuleNote(live, 'beat-mod', { id: 'n2', text: 'new', createdAt: now }))

  // Bank lookups, local answers, /f and ⌘K bank results.
  expect(localAnswer('what is Variance?', live.bank ?? [], live)).toBeUndefined()
  // The parity sheet entry is the one allowed lookup.
  expect(localAnswer('what is MSE?', live.bank ?? [], live)?.entry.id).toBe('b-sheet')
  expect(localAnswerFor(live, 'what is Variance?')).toBeUndefined()
  expect(localAnswerFor(live, 'what is MSE?')?.entry.id).toBe('b-sheet')
  expect(bankLookupItems(live.bank ?? [], '', live).map((e) => e.id)).toEqual(['b-sheet'])
  expect(bankLookupItems(live.bank ?? [], 'Variance', live)).toEqual([])
  expect(subjectBankLookupItems(live, '').map((e) => e.id)).toEqual(['b-sheet'])
  expect(startDrill(live.bank ?? [], { subject: live })).toEqual([])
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
  const workspaceTurn = applyWorkspaceTurn(live, parsed, share, clock())
  expect(workspaceTurn.data).toEqual(live)
  expect(workspaceTurn.spawned).toEqual([])

  // Mixed set is also a desk activity: it refuses or does not include work? The gate on
  // help still covers the card; the sitting itself remains untouched.
  expect(buildMixedSet(live, { size: 6, minTopics: 3, seed: 1, day }).reason).toBeDefined()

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
  live = flag(live, areaId, true).data
  const submitted = submit(live, clock(now + 3000)).data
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
  const submitted = submit(live, clock(now + 3000)).data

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
  // Only the closed set is accepted by the subject schema.
  expect(
    subject.safeParse({
      ...submitted,
      sitting: { ...submitted.sitting!, misses: [{ itemId: areaId, type: 'numeric', cause: 'boredom', at: 1, day }] },
    }).success,
  ).toBe(false)
})

test('the three-question wrapper adjusts the plan through the review ladder and never writes evidence', () => {
  const data = baseSubject()
  const baseId = itemId(data, (i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)
  const started = startSitting(data, clock(), { itemIds: [baseId] })
  const submitted = submit(answer(started.data, baseId, '1', now + 1000).data, clock(now + 2000)).data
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
  const submitted = submit(answer(started.data, baseId, '9', now + 1000).data, clock(now + 2000)).data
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
