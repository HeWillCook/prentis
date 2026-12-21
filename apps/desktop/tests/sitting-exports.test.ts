import { expect, test } from 'vitest'
import * as app from '../src/app'
import * as learning from '../src/learning'
import {
  addBankEntry,
  addChatMessage,
  bankReaderSelection,
  addModule,
  addModuleNote,
  answer,
  applyModuleUpdate,
  applyWorkspaceTurn,
  bankLookupItems,
  beatBlockKey,
  beatTaskKey,
  beatWalkthroughPatch,
  buildMixedSet,
  buildSheet,
  checkItem,
  closeModule,
  confirmBankEntry,
  createActivityModule,
  deferReview,
  drillPrompt,
  editBankEntry,
  finishTurn,
  freshBeatVariant,
  holdReview,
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
  pinBankEntry,
  proposeBankEntries,
  recallResult,
  recordBeatEvidence,
  recordConfusion,
  recordDrillOutcome,
  recordReviewResult,
  recordStep,
  removeBankEntry,
  removeReaderClip,
  annotateReaderClip,
  notesExport,
  shareNote,
  learnerNotesForTeacher,
  proposeExamQuestions,
  keepExamKey,
  fixExamKey,
  removeExamQuestion,
  markSittingExamQuestion,
  examShare,
  subjectExport,
  revealBeatAnswer,
  revealBeatMilestone,
  revealChatSpoiler,
  revealModuleIntroSpoiler,
  revealModuleNoteSpoiler,
  reviewCheckpoint,
  saveReaderClip,
  saveSheet,
  searchBank,
  setModuleIntro,
  setSittingClock,
  sittingAllows,
  startDrill,
  startSitting,
  subjectBankLookupItems,
  subjectItems,
  updateModuleWork,
  type Clock,
} from '../src/app'
import {
  bankEntry,
  beat,
  classContract,
  type BankEntry,
  type Beat,
  type Subject,
} from '../src/contracts'

const sittingGated = [
  'abandonRound',
  'advanceRound',
  'editRound',
  'logAttempt',
  'markRoundAssisted',
  'recordInterviewQuestion',
  'saveInterviewSettings',
  'saveStory',
  'scoreRound',
  'startRound',
  'addBankEntry',
  'addChatMessage',
  'applyModuleUpdate',
  'applyWorkspaceTurn',
  'bankLookupItems',
  'bankReaderSelection',
  'beatWalkthroughPatch',
  'buildMixedSet',
  'confirmBankEntry',
  'deferReview',
  'editBankEntry',
  'finishTurn',
  'freshBeatVariant',
  'holdReview',
  'localAnswer',
  'localAnswerFor',
  'nextBeatHint',
  'nextMilestoneHint',
  'noteHelp',
  'openBankModule',
  'parkStep',
  'pinBankEntry',
  'proposeBankEntries',
  'recordBeatEvidence',
  'recordConfusion',
  'recordDrillOutcome',
  'recordReviewResult',
  'recordStep',
  'removeBankEntry',
  'removeReaderClip',
  'annotateReaderClip',
  'notesExport',
  'shareNote',
  'learnerNotesForTeacher',
  'proposeExamQuestions',
  'keepExamKey',
  'fixExamKey',
  'removeExamQuestion',
  'markSittingExamQuestion',
  'examShare',
  'subjectExport',
  'revealBeatAnswer',
  'revealBeatMilestone',
  'revealChatSpoiler',
  'revealModuleIntroSpoiler',
  'revealModuleNoteSpoiler',
  'reviewCheckpoint',
  'saveReaderClip',
  'saveSheet',
  'sittingAllows',
  'startDrill',
  'subjectBankLookupItems',
  'updateModuleWork',
] as const

const notHelp = [
  'exportFolderName',
  'asksForInterviewHint',
  'firstInterviewGap',
  'interviewCoverage',
  'interviewEnabled',
  'interviewPhase',
  'interviewTiming',
  'mockProblem',
  'abandon',
  'acceptPlan',
  'acceptProfileText',
  'accessChoice',
  'accessData',
  'accessTypeScale',
  'activeExplanation',
  'activeSitting',
  'addDays',
  'addModule',
  'addModuleNote',
  'addReply',
  'advancePath',
  'answer',
  'answerBlindReview',
  'applyFolderEdits',
  'applyOverview',
  'applyProfile',
  'applyStruggles',
  'applyWrapper',
  'autoFitFrames',
  'availableCommands',
  'bankBodyKey',
  'bankBodyKeys',
  'bankEntryDetail',
  'bankEntryWarnings',
  'beatBlockHelp',
  'beatBlockKey',
  'beatHelpUsed',
  'beatMilestoneKey',
  'beatStageDone',
  'beatSummary',
  'beatTaskKey',
  'blindReviewItems',
  'calibrationIntro',
  'canShareEntry',
  'canShareHelp',
  'canShareModule',
  'canSubmit',
  'changeMain',
  'chatAbout',
  'chatFocus',
  'checkExport',
  'checkpoint',
  'clearBoardPendingHelp',
  'closeModule',
  'commandsFor',
  'compareBlindReview',
  'comparisonCheckpoint',
  'continueBoard',
  'contractForTeacher',
  'contractSummary',
  'courseOverview',
  'createActivityModule',
  'createJournal',
  'createLesson',
  'createReferenceModule',
  'createWalkthroughModule',
  'currentMethod',
  'dayNumber',
  'daysBetween',
  'defaultDetails',
  'deleteModule',
  'deriveProgress',
  'deriveRollupProgress',
  'describeModuleFocus',
  'describeOpenModules',
  'dismissModuleIntro',
  'dismissModuleNote',
  'distribution',
  'drillableEntries',
  'drilledChange',
  'dueReview',
  'earnsRetention',
  'effectiveEvidence',
  'ensureWorkspace',
  'evidenceTaskId',
  'examDate',
  'exampleOrder',
  'findArtifacts',
  'findBankDuplicate',
  'findMentions',
  'finishLesson',
  'fitsWork',
  'flag',
  'focusModule',
  'foldIntoBeat',
  'formulaText',
  'guidance',
  'hasLearnerState',
  'helpKinds',
  'holdBackSpoilers',
  'holdBackText',
  'interactiveBeatEntries',
  'isBankModule',
  'isBeatComplete',
  'isInteractiveBeatBlock',
  'isPracticeCopy',
  'isStuck',
  'isVisualCompanion',
  'itemAnswerSeen',
  'itemFamily',
  'itemTaskId',
  'keepDetourOnDesk',
  'keepSlipDraft',
  'kindLabel',
  'learnerBrief',
  'legacyModuleId',
  'lessonContext',
  'lessonShare',
  'allExamItems',
  'examItemId',
  'examItems',
  'examQuestionFor',
  'keptExamItems',
  'parseExamReply',
  'practiceExams',
  'sittingItems',
  'examReads',
  'libraryEntries',
  'localEntry',
  'locateItem',
  'lookupCountsAsHelp',
  'mainThread',
  'matchCommands',
  'matchesSheetTopic',
  'mergeRollups',
  'migrateBankModules',
  'migrateLearnerBankEntries',
  'minimizeModule',
  'moduleTargets',
  'moveExport',
  'navigateWork',
  'neverSuggestSlip',
  'newSubject',
  'nextCheckpointBlock',
  'nextDue',
  'normalize',
  'notNowSlipDraft',
  'notebookPages',
  'onSheet',
  'openDocumentSource',
  'openKeyDispute',
  'openModule',
  'openPractice',
  'openingOffer',
  'overviewOf',
  'parkReturned',
  'parseFiling',
  'parseLesson',
  'parseSlash',
  'pathLevels',
  'plainText',
  'planOlderSubject',
  'planReview',
  'plotValues',
  'preview',
  'quickItems',
  'rankToday',
  'reachBeatStage',
  'reduceLesson',
  'registerFiles',
  'removeSaved',
  'renameSaved',
  'requestedKind',
  'resolveDocumentSource',
  'resolveKeyDispute',
  'restoreDraft',
  'restoreModule',
  'retries',
  'returnToWork',
  'revertPath',
  'reviewCandidates',
  'reviewCountLabel',
  'rollupEvidence',
  'runTurn',
  'sameChoice',
  'saveModule',
  'savedFor',
  'savedItems',
  'searchQuick',
  'searchWithPage',
  'selectFreshItems',
  'setAccess',
  'setModuleIntro',
  'setPacks',
  'setSittingClock',
  'setWorkspaceStatus',
  'settleCorrectedKeys',
  'shareFocus',
  'sheetRule',
  'sittingEntries',
  'sittingMissReview',
  'sittingTime',
  'slipDraftFor',
  'slipDrafts',
  'slipLabel',
  'slipLedger',
  'slipLedgerOf',
  'snapshotLesson',
  'startSitting',
  'starter',
  'steerQuestion',
  'stepAt',
  'stepProgress',
  'stuckAt',
  'studyReply',
  'subjectHistory',
  'subjectItems',
  'submit',
  'suggestReview',
  'suggestSavedName',
  'summarize',
  'tagMiss',
  'taskHash',
  'taskOf',
  'todayLeadLabel',
  'toggleSittingClock',
  'trajectory',
  'uniqueSectionIds',
  'unpark',
  'updateContract',
  'updateModuleDocument',
  'usableBankEntries',
  'verificationWarnings',
  'wrapperPlan',
  'currentLessonTopic',
  'lessonNotes',
  'migrateReaderClips',
  'noteTopics',
  'beatWorkHasRealWork',
  'beatWorkPatchAdvances',
  'changedSince',
  'clampDeskMain',
  'deskLayout',
  'loadToday',
  'reviewLeadLabel',
  'round4',
  'setDeskSplit',
  'sideShareFloor',
  'touchBeatWork',
  // Which teacher and model a request names (ADR 15). They pick a provider, never help, and a
  // sitting still refuses every teacher send before one is chosen.
  'harnessInstall',
  'laneFor',
  'laneModels',
  'parseConnected',
  'parseTeacherChoice',
  'providerIssue',
  'recommendedModel',
  'switchOffer',
  'switchTo',
] as const

// The reviewer named these: their only UI callers are unmounted during a sitting, so the
// takeover tests cover them rather than each function carrying its own gate.
const blockedByTakeover = [
  'interviewDataFor',
  'guardInterviewReply',
  'interviewRetries',
  'storyOptions',
  'storyReply',
  'ensureBankModule',
  'openSaved',
  'pinBlockAsReference',
  'updateModuleCompanionWork',
  'updateModulePart',
  'withWorkspace',
] as const

// Reviewer-named moved helpers that serve help or the off-sheet bank directly. Each carries
// its own active-sitting restriction or rests on one, so a future sitting question slot
// cannot bypass the second line of defence by calling it directly.
const sittingRestricted = ['buildSheet', 'checkItem', 'drillPrompt', 'recallResult', 'searchBank'] as const

const day = '2026-12-14'
const now = Date.UTC(2026, 11, 14, 10)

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
          variants: [{ prompt: 'Find the residual for x = 3.', answerExpr: '2', why: '6 - 4 = 2.' }],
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

const other: BankEntry = bankEntry.parse({ ...formula, id: 'b-other', title: 'Variance', body: 'Var = 1' })
const suggested: BankEntry = bankEntry.parse({
  ...formula,
  id: 'b-suggested',
  title: 'Suggested',
  body: 'Suggested = 1',
  status: 'unverified',
  by: 'teacher',
})

function fixture() {
  let data = newSubject('sit', 'Exam')
  data = addModule(
    data,
    createActivityModule('beat-mod', algebra, 10, [], 'agent', 'algebra', 0, { role: 'primary' }),
  )
  data = {
    ...data,
    topics: ['algebra'],
    contract: classContract.parse({ exam: { date: '2026-12-20' } }),
    sheet: { entryIds: ['b-sheet'], updatedAt: 1 },
    bank: [formula, other, suggested],
    threads: [
      {
        ...data.threads[0]!,
        entries: [{ ...localEntry(algebra), topicId: 'algebra' }],
        current: 0,
      },
    ],
  }
  data = addChatMessage(data, 'beat-mod', {
    from: 'teacher',
    text: 'Original: 1',
    spoiler: 'Held: 1',
    at: 20,
  }).data
  data = addModuleNote(data, 'beat-mod', { id: 'note-1', text: 'Hint', spoiler: 'Held hint', createdAt: 21 })
  data = setModuleIntro(data, 'beat-mod', { text: 'Intro', spoiler: 'Held intro' })
  let seq = 0
  const clock = (at = now): Clock => ({ now: at, day, id: () => 'sit-' + ++seq })
  const item = subjectItems(data).find((i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)!
  const started = startSitting(data, clock(), { itemIds: [item.id] }).data
  const live = answer(started, item.id, '1', now + 1000).data
  const mod = live.workspace!.modules.find((m) => m.id === 'beat-mod')!
  const work = mod.kind === 'activity' ? mod.work : { index: 0, input: '', shown: false }
  return { clock, item, live, mod, work }
}

function interviewDuringSitting(live: Subject) {
  const data: Subject = { ...live, packs: ['interview'], sitting: undefined }
  const started = app.startRound(data, 'round', now)!
  return { ...started, sitting: live.sitting }
}

const refusedCases: Record<(typeof sittingGated)[number], (f: ReturnType<typeof fixture>) => boolean> = {
  abandonRound: ({ live }) => !app.abandonRound(interviewDuringSitting(live), 'round', now),
  advanceRound: ({ live }) => !app.advanceRound(interviewDuringSitting(live), 'round', 'intro', now),
  editRound: ({ live }) => !app.editRound(interviewDuringSitting(live), 'round', 'intro', 'Sample', now),
  markRoundAssisted: ({ live }) => !app.markRoundAssisted(interviewDuringSitting(live), 'round', true, now + 180_000),
  recordInterviewQuestion: ({ live }) => !app.recordInterviewQuestion(interviewDuringSitting(live), 'round', 'Hint?', now + 180_000),
  logAttempt: ({ live }) => !app.logAttempt(interviewDuringSitting(live), {
    id: 'attempt', title: 'Sample', url: 'https://leetcode.com/problems/sample/', help: 'hinted',
    solved: true, minutes: 10, bug: 'Off by one', retry: 'Check the first element',
  }, { now, day }),
  saveInterviewSettings: ({ live }) => !app.saveInterviewSettings(interviewDuringSitting(live), {
    principles: ['Ownership'], starTarget: 1, genaiTarget: 1,
  }),
  saveStory: ({ live }) => !app.saveStory(interviewDuringSitting(live), {
    id: 'story', title: 'Sample', kind: 'star', situation: 'A device failed', task: 'Find the cause',
    actions: 'I ran a test', result: 'The test passed', principles: ['Ownership'],
  }),
  scoreRound: ({ live }) => !app.scoreRound(interviewDuringSitting(live), 'round', 'no ""\nno ""\nno ""\nno ""',
    { day, now: now + 60 * 60_000 }),
  startRound: ({ live }) => !app.startRound({ ...live, packs: ['interview'] }, 'round', now),
  addBankEntry: (f) =>
    !!addBankEntry(
      f.live,
      { kind: 'formula', title: 'New', body: 'New = 1', source: { kind: 'learner', label: 'Typed it in' }, by: 'learner' },
      f.clock(),
      true,
    ).reason,
  addChatMessage: (f) => !!addChatMessage(f.live, 'beat-mod', { from: 'learner', text: 'help?', at: now }).reason,
  applyModuleUpdate: (f) => !!applyModuleUpdate(f.live, { moduleId: 'beat-mod', title: 'Changed' }).reason,
  applyWorkspaceTurn: (f) => {
    const parsed = parseLesson(JSON.stringify({ text: 'Here is a hint.' }))
    const share = {
      ...lessonContext(f.live, 1),
      refs: [],
      id: f.live.id,
      install: 'local' as const,
      model: 'gemini-4-neon-medium' as const,
      revision: 1,
      check: 'hint',
      focus: JSON.stringify({ request: 'hint', submission: 'exercise' }),
    }
    return !!applyWorkspaceTurn(f.live, parsed, share, f.clock()).reason
  },
  bankLookupItems: (f) => !!bankLookupItems(f.live.bank ?? [], 'Variance', f.live).reason,
  bankReaderSelection: (f) => !!bankReaderSelection(f.live, 'any-source', 1, 'Text', f.clock()).reason,
  beatWalkthroughPatch: (f) => !!beatWalkthroughPatch(f.work.beat ?? { stage: 0 }, '0:0', 0, f.live).reason,
  buildMixedSet: (f) => !!buildMixedSet(f.live, { day, dayOf: (at) => new Date(at).toISOString().slice(0, 10) }).reason,
  confirmBankEntry: (f) => !!confirmBankEntry(f.live, 'b-suggested', f.clock()).reason,
  deferReview: (f) => !!deferReview(f.live, 'any-item', '2026-12-15', f.clock()).reason,
  editBankEntry: (f) => !!editBankEntry(f.live, 'b-sheet', { title: 'X' }, f.clock()).reason,
  finishTurn: (f) => {
    const parsed = parseLesson(JSON.stringify({ text: 'Here is a hint.' }))
    const share = {
      ...lessonContext(f.live, 1),
      refs: [],
      id: f.live.id,
      install: 'local' as const,
      model: 'gemini-4-neon-medium' as const,
      revision: 1,
      check: 'hint',
      focus: JSON.stringify({ request: 'hint', submission: 'exercise' }),
    }
    return !!finishTurn(f.live, f.live, parsed, share, f.clock()).reason
  },
  freshBeatVariant: (f) => {
    const block = algebra.stages[0]!.blocks[0] as Extract<Beat['stages'][number]['blocks'][number], { kind: 'checkpoint' }>
    return !!freshBeatVariant(
      block,
      { stage: 0, completed: { '0:0': 'assisted' } },
      '0:0',
      0,
      f.live,
    ).reason
  },
  holdReview: (f) =>
    !!holdReview(
      f.live,
      { id: 'any-item', ref: { kind: 'bank', entry: 'b-sheet' }, title: 'MSE', kind: 'recall', due: day, overdue: 0, step: 0 },
      f.clock(),
    ).reason,
  localAnswer: (f) => !!localAnswer('what is Variance?', f.live.bank ?? [], f.live).reason,
  localAnswerFor: (f) => !!localAnswerFor(f.live, 'what is Variance?').reason,
  nextBeatHint: (f) => !!nextBeatHint({ stage: 0 }, '0:0', 0, 1, false, f.live).reason,
  nextMilestoneHint: (f) => !!nextMilestoneHint({ stage: 0 }, '0:0:v0:m0', 0, 1, false, f.live).reason,
  noteHelp: (f) => noteHelp(f.live, { thread: 'first', board: 0, step: 0 }, 'hint') === f.live,
  openBankModule: (f) => !!openBankModule(f.live, now, true).reason,
  parkStep: (f) =>
    !!parkStep(f.live, { thread: 'first', board: 0, step: 0 }, { reason: 'Later', returnBy: '2026-12-20' }, f.clock())
      .reason,
  pinBankEntry: (f) => !!pinBankEntry(f.live, 'b-sheet').reason,
  proposeBankEntries: (f) =>
    !!proposeBankEntries(
      f.live,
      [{ kind: 'formula', title: 'New', body: 'New = 1', source: { kind: 'learner', label: 'Typed it in' }, by: 'learner' }],
      f.clock(),
    ).reason,
  recordBeatEvidence: (f) =>
    recordBeatEvidence(
      f.live,
      { thread: 'first', board: 0, step: 0 },
      {
        taskKey: beatTaskKey(algebra, 0, 0, 'Find the residual for x = 2.'),
        result: 'match',
        keyed: true,
        help: { hint: 0, walkthrough: false, visual: false, revealed: false },
        beatComplete: false,
      },
      f.clock(),
    ) === f.live,
  recordConfusion: (f) =>
    !!recordConfusion(f.live, { itemId: f.item.id, picked: 'a', correct: 'b' }, f.clock()).reason,
  recordDrillOutcome: (f) => !!recordDrillOutcome(f.live, 'b-sheet', 'correct', f.clock()).reason,
  recordReviewResult: (f) =>
    !!recordReviewResult(
      f.live,
      { id: 'any-item', ref: { kind: 'bank', entry: 'b-sheet' }, title: 'MSE', kind: 'recall', due: day, overdue: 0, step: 0 },
      { kind: 'bank', outcome: 'correct' },
      f.clock(),
    ).reason,
  recordStep: (f) =>
    recordStep(f.live, { thread: 'first', board: 0, step: 0 }, 'match', true, f.clock()) === f.live,
  removeBankEntry: (f) => !!removeBankEntry(f.live, 'b-sheet').reason,
  removeReaderClip: (f) => !!removeReaderClip(f.live, 'clip-1').reason,
  // These refuse on the sitting lock itself, before looking for the clip.
  annotateReaderClip: (f) => /sitting/i.test(annotateReaderClip(f.live, 'clip-1', { note: 'x' }).reason ?? ''),
  notesExport: (f) => /sitting/i.test(notesExport(f.live).reason ?? ''),
  shareNote: (f) => /sitting/i.test(shareNote(f.live, { clipId: 'clip-1' }, false).reason ?? ''),
  // Practice exams refuse on the sitting lock itself, before looking for the file or question.
  proposeExamQuestions: (f) =>
    /sitting/i.test(proposeExamQuestions(f.live, 'src-n', [{ stem: 'Q', key: '1', answer: 'number' }], f.clock()).reason ?? ''),
  keepExamKey: (f) => /sitting/i.test(keepExamKey(f.live, 'q-1', f.clock()).reason ?? ''),
  fixExamKey: (f) => /sitting/i.test(fixExamKey(f.live, 'q-1', '2', f.clock()).reason ?? ''),
  removeExamQuestion: (f) => /sitting/i.test(removeExamQuestion(f.live, 'q-1').reason ?? ''),
  examShare: (f) => /sitting/i.test(examShare(f.live, 1, 'managed', 'gemini-4-neon-medium', 'src-n', []).reason ?? ''),
  subjectExport: (f) => /sitting/i.test(subjectExport(f.live, 1, '2026-12-20').reason ?? ''),
  markSittingExamQuestion: (f) => /submit the sitting/i.test(markSittingExamQuestion(f.live, f.item.id).reason ?? ''),
  // During a sitting the teacher gets no notes at all.
  learnerNotesForTeacher: (f) => {
    const withNote = {
      ...f.live,
      sources: [{ id: 'src-n', name: 'Notes.md', count: 1, gaps: 0 }],
      clips: [{ id: 'clip-n', sourceId: 'src-n', page: 1, text: 'A shared line.', kind: 'highlight' as const, createdAt: 1 }],
    }
    const after = { ...withNote, sitting: { ...withNote.sitting!, status: 'submitted' as const } }
    return learnerNotesForTeacher(withNote) === undefined && learnerNotesForTeacher(after) !== undefined
  },
  revealBeatAnswer: (f) => !!revealBeatAnswer(f.work.beat ?? { stage: 0 }, '0:0', f.live).reason,
  revealBeatMilestone: (f) => !!revealBeatMilestone(f.work.beat ?? { stage: 0 }, '0:0', '0:0:v0:m0', f.live).reason,
  revealChatSpoiler: (f) => !!revealChatSpoiler(f.live, 'beat-mod', 0).reason,
  revealModuleIntroSpoiler: (f) => !!revealModuleIntroSpoiler(f.live, 'beat-mod').reason,
  revealModuleNoteSpoiler: (f) => !!revealModuleNoteSpoiler(f.live, 'beat-mod', 'note-1').reason,
  reviewCheckpoint: (f) =>
    reviewCheckpoint(f.live, {
      id: 'any-item',
      ref: { kind: 'checkpoint', thread: 'first', board: 0, block: beatBlockKey(0, 0) },
      title: 'Find the residual for x = 2.',
      kind: 'recall',
      due: day,
      overdue: 0,
      step: 0,
    }) === undefined,
  saveReaderClip: (f) => !!saveReaderClip(f.live, 'any-source', 1, 'Text', f.clock()).reason,
  saveSheet: (f) => !!saveSheet(f.live, ['b-sheet'], f.clock()).reason,
  sittingAllows: (f) => !sittingAllows(f.live, 'hint').allowed,
  startDrill: (f) => !!startDrill(f.live.bank ?? [], f.live).reason,
  subjectBankLookupItems: (f) => !!subjectBankLookupItems(f.live, 'Variance').reason,
  updateModuleWork: (f) =>
    updateModuleWork(f.live, 'beat-mod', { ...f.work, shown: true }) === f.live,
}

const restrictedCases: Record<(typeof sittingRestricted)[number], (f: ReturnType<typeof fixture>) => boolean> = {
  buildSheet: (f) => {
    const sheet = buildSheet(f.live)
    return sheet.entries.length === 1 && sheet.entries[0]?.id === 'b-sheet'
  },
  checkItem: (f) => {
    const other = subjectItems(f.live).find((item) => item.ref.kind === 'bank' && item.ref.entry === 'b-other')!
    return checkItem(f.live, other, 'Var = 1') === undefined && !!checkItem(f.live, f.item, '1')
  },
  drillPrompt: (f) => {
    const other = f.live.bank!.find((entry) => entry.id === 'b-other')!
    const sheet = f.live.bank!.find((entry) => entry.id === 'b-sheet')!
    return drillPrompt(other, f.live) === undefined && drillPrompt(sheet, f.live) !== undefined
  },
  recallResult: (f) => {
    const other = f.live.bank!.find((entry) => entry.id === 'b-other')!
    const sheet = f.live.bank!.find((entry) => entry.id === 'b-sheet')!
    return (
      recallResult(other, 'Var = 1', f.live).outcome === 'unchecked' &&
      recallResult(sheet, 'MSE = SSE / (n - p)', f.live).outcome === 'correct'
    )
  },
  searchBank: (f) => {
    const all = searchBank(f.live.bank ?? [], '', { subject: f.live })
    const offSheet = searchBank(f.live.bank ?? [], 'Variance', { subject: f.live })
    return all.length === 1 && all[0]?.id === 'b-sheet' && offSheet.length === 0
  },
}

test('every exported function of app and learning is classified as sitting-gated, restricted, takeover-blocked or not help', () => {
  const functions = new Set<string>()
  for (const mod of [app, learning]) {
    for (const [name, value] of Object.entries(mod)) {
      if (typeof value === 'function') functions.add(name)
    }
  }
  const gated = new Set<string>(sittingGated)
  const restricted = new Set<string>(sittingRestricted)
  const other = new Set<string>(notHelp)
  const blocked = new Set<string>(blockedByTakeover)
  expect([...gated].filter((name) => other.has(name) || blocked.has(name) || restricted.has(name))).toEqual([])
  expect([...restricted].filter((name) => other.has(name) || blocked.has(name))).toEqual([])
  expect([...blocked].filter((name) => other.has(name))).toEqual([])
  expect(blocked.size).toBe(blockedByTakeover.length)
  expect(restricted.size).toBe(sittingRestricted.length)
  const unclassified = [...functions]
    .filter((name) => !gated.has(name) && !restricted.has(name) && !other.has(name) && !blocked.has(name))
    .sort()
  expect(unclassified).toEqual([])
  const stale = [...gated, ...restricted, ...other, ...blocked].filter((name) => !functions.has(name)).sort()
  expect(stale).toEqual([])
})

test.each(sittingGated)('%s refuses during an active sitting', (name) => {
  expect(refusedCases[name](fixture())).toBe(true)
})

test.each(sittingRestricted)('%s restricts during an active sitting', (name) => {
  expect(restrictedCases[name](fixture())).toBe(true)
})
