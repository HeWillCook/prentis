import { z } from 'zod'
import { canvas, answerCheck } from './canvas'
import { beat, beatBlock, beatWork } from './beat'
import { id } from './activity'
import { bankEntry, bankSource } from './bank'
import { packId, type PackId } from './packs'
import { interviewData } from './interview'
import { classContract, examDay, type TeacherClassContract } from './classContract'
import { discriminationRecord, maxDiscrimination } from './items'
import { sittingRun } from './sitting'
import { examQuestion, maxExamQuestions } from './exam'
import { readerClip, writingDraft, writingLimits, type TeacherNotes } from './writing'
import {
  evidenceRecord,
  keyDispute,
  overview,
  parked,
  pendingHelp,
  reviewQueue,
  struggle,
  slipDismissal,
  type LearnerProfile,
  type OverviewPatch,
  type ParkRequest,
  type ProfilePatch,
  type StrugglePatch,
} from './memory'

const title = z.string().trim().min(1).max(300)
const prose = z.string().trim().min(1).max(2400)
const parameter = z.number().min(-1000).max(1000)
const plot = z
  .strictObject({
    kind: z.literal('plot'),
    title,
    family: z.enum(['normal', 'binomial', 'poisson', 'exponential']),
    sample: z.int().min(1).max(10000).optional(),
    tail: z.enum(['left', 'right']).optional(),
    a: parameter,
    b: parameter,
    x: z.number().min(-10000).max(10000),
  })
  .refine(({ family, a, b }) => {
    if (family === 'normal') return b >= 0.01
    if (family === 'binomial') return Number.isInteger(a) && a >= 1 && a <= 100 && b >= 0 && b <= 1
    return a >= 0.01 && a <= 100
  })
const pair = z.strictObject({ ask: prose, why: prose, check: answerCheck.optional() })
export const activity = z.discriminatedUnion('kind', [
  plot,
  canvas,
  beat,
  z.strictObject({
    kind: z.literal('ode'),
    title,
    a: z.number().min(-5).max(5),
    b: parameter,
    initial: parameter,
  }),
  z.strictObject({ kind: z.literal('steps'), title, steps: z.array(pair).min(1).max(15) }),
  z.strictObject({ kind: z.literal('cards'), title, cards: z.array(pair).min(1).max(30) }),
  z
    .strictObject({
      kind: z.literal('quiz'),
      title,
      choices: z.array(title).min(2).max(6).optional(),
      answer: prose,
      why: prose,
    })
    .refine(
      (q) => !q.choices || (new Set(q.choices).size === q.choices.length && q.choices.includes(q.answer)),
    ),
  z.strictObject({ kind: z.literal('diagram'), title, nodes: z.array(title).min(2).max(10) }),
  z.strictObject({ kind: z.literal('path'), title, topics: z.array(title).min(1).max(16) }),
])
export type Activity = z.infer<typeof activity>
export const passage = z.strictObject({ label: title, text: z.string().max(6000) })
export const importLimits = { files: 2000, passages: 100_000 } as const
export const diskFile = z.strictObject({
  path: z.string().min(1).max(4096),
  size: z.int().nonnegative(),
  stamp: z.string().max(128),
})
export type DiskFile = z.infer<typeof diskFile>
export const folderReport = z.strictObject({
  root: z.string(),
  revision: z.int().positive(),
  files: z.array(diskFile),
  edits: z.array(z.strictObject({ path: z.string(), body: z.string(), key: z.string().optional() })),
  warnings: z.array(z.string()),
})
export type FolderReport = z.infer<typeof folderReport>
export type FolderEdit = FolderReport['edits'][number]
export const filingPlan = z
  .array(
    z.strictObject({
      folder: z
        .string()
        .min(1)
        .max(60)
        .regex(/^[^./:\\][^/:\\]*$/)
        .refine((name) => name.trim() === name),
      files: z
        .array(
          z
            .int()
            .min(0)
            .max(importLimits.files - 1),
        )
        .min(1)
        .max(importLimits.files),
    }),
  )
  .max(64)
  .refine((groups) => {
    const ids = groups.flatMap((group) => group.files)
    return new Set(ids).size === ids.length
  })
export type FilingPlan = z.infer<typeof filingPlan>
export interface FolderPort {
  unavailable?(id: string): number
  create?(data: Subject): Promise<{ data: Subject; revision: number } | null>
  open?(): Promise<{ data: Subject; revision: number } | null>
  organize?(id: string, revision: number, groups: FilingPlan): Promise<{ data: Subject; revision: number }>

  status(id: string): Promise<string | null>
  manage(id: string, action: 'link' | 'refresh' | 'reveal'): Promise<FolderReport | null>
  stage(offset: number, bytes: ArrayBuffer): Promise<void>
  copy(id: string, name: string, size: number): Promise<DiskFile>
  readFile?(id: string, path: string): Promise<{ data: string; size: number }>
  warning(id: string): string | undefined
}
export const storedMaterial = z
  .strictObject({
    id,
    name: title,
    disk: diskFile.optional(),
    count: z.int().positive().max(importLimits.passages).optional(),
    gaps: z.int().nonnegative().optional(),
  })
  .refine((s) =>
    s.count === undefined ? !!s.disk && s.gaps === undefined : s.gaps !== undefined && s.gaps <= s.count,
  )
export type StoredMaterial = z.infer<typeof storedMaterial>
export const locatedPassage = passage.extend({
  page: z
    .int()
    .min(0)
    .max(importLimits.passages - 1),
})
export type LocatedPassage = z.infer<typeof locatedPassage>
const work = z.strictObject({
  node: z.int().min(1).max(10).optional(),
  value: z.number().min(-10000).max(10000).optional(),
  index: z.int().min(0).max(30),
  input: z.string().max(2000),
  shown: z.boolean(),
  params: z.tuple([z.number(), z.number(), z.number()]).optional(),
  sample: z.int().min(1).max(10000).optional(),
  tail: z.enum(['left', 'right']).optional(),
  responses: z
    .record(
      z.string().regex(/^[0-9]{1,2}$/),
      z.strictObject({ input: z.string().max(2000), shown: z.boolean() }),
    )
    .optional(),
  beat: beatWork.optional(),
})
export type Work = z.infer<typeof work>
export const blankWork: Work = { index: 0, input: '', shown: false }
export const reference = z.strictObject({
  id,
  page: z
    .int()
    .min(0)
    .max(importLimits.passages - 1),
  label: title.optional(),
})
export type Reference = z.infer<typeof reference>
const pathStep = z.strictObject({ topic: title, task: title, minutes: z.int().min(1).max(120) })
export const proposal = z
  .strictObject({
    outcome: z.string().trim().min(1).max(500),
    reason: prose,
    next: z.int().positive(),
    steps: z
      .array(pathStep.extend({ id: id.optional() }))
      .min(1)
      .max(16),
  })
  .refine(
    (p) =>
      p.next <= p.steps.length && new Set(p.steps.map((s) => s.topic.toLowerCase())).size === p.steps.length,
  )
export type Proposal = z.infer<typeof proposal>
const journey = z
  .strictObject({
    steps: z.array(pathStep.extend({ id })).min(1).max(60),
    next: id,
    reason: prose,
    accepted: z.int().nonnegative(),
    archived: z.array(z.strictObject({ id, name: title })).max(1000),
  })
  .refine(
    (p) => p.steps.some((s) => s.id === p.next) && new Set(p.steps.map((s) => s.id)).size === p.steps.length,
  )
// Append only: the first id labels entries saved before a model was recorded (ADR 15).
export const teacherModels = [
  'gemini-4-neon-medium',
  'gemini-4-carbon-medium',
  'gemini-4-hydrogen-medium',
  'claude-haiku-5-5',
  'claude-sonnet-5-5',
  'claude-opus-5-5',
  'gpt-6-luna',
  'gpt-6.2-sol',
  'gpt-6.3-astra',
] as const
export type TeacherModel = (typeof teacherModels)[number]
export const modelNames: Record<TeacherModel, string> = {
  'gemini-4-neon-medium': 'Gemini 4 Neon',
  'gemini-4-carbon-medium': 'Gemini 4 Carbon',
  'gemini-4-hydrogen-medium': 'Gemini 4 Hydrogen',
  'claude-haiku-5-5': 'Claude Haiku 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-opus-5-5': 'Claude Opus 5.5',
  'gpt-6-luna': 'GPT-6 Luna',
  'gpt-6.2-sol': 'GPT-6.2 Sol',
  'gpt-6.3-astra': 'GPT-6.3 Astra',
}
export function providerName(model: TeacherModel) {
  return model.startsWith('gemini-')
    ? 'Google'
    : model.startsWith('claude-')
      ? 'Anthropic'
      : model.startsWith('gpt-')
        ? 'OpenAI'
        : 'Your provider'
}
export const recall = z.strictObject({
  key: z.string().regex(/^(?:activity-\d+-\d+|source-[A-Za-z0-9_-]{1,64})$/),
  reason: title,
})
const annotation = { version: z.literal(1), label: title }
const sampleSize = z.int().min(1).max(10000)
const target = z.union([
  z.enum(['step', 'a', 'b', 'initial', 'cutoff', 'sample', 'tail', 'control']),
  z.int().min(1).max(15),
])
export const explanation = z.union([
  z.strictObject({ ...annotation, kind: z.literal('point'), target, mark:z.int().min(1).max(48).optional() }),
  z.strictObject({
    ...annotation,
    kind: z.literal('demonstrate'),
    tool: activity.refine((t) => t.kind !== 'path'),
  }),
  z.strictObject({ ...annotation, kind: z.literal('compare'), sample: sampleSize }),
  z.strictObject({ ...annotation, kind: z.literal('compare'), initial: parameter }),
])
export type Explanation = z.infer<typeof explanation>
const savedHelp = z
  .strictObject({
    at: z.int().min(0).max(499),
    focus: z.string().max(12000),
    pointedText: prose.optional(),
    action: explanation,
    sourceIds: z.array(id).max(importLimits.files).optional(),
    // Only comparisons need the original values for independent replay.
    base: z
      .union([
        z.strictObject({
          kind: z.literal('normal'),
          mean: parameter,
          sd: parameter.min(0.01),
          sample: sampleSize,
        }),
        z.strictObject({
          kind: z.literal('ode'),
          a: parameter.min(-5).max(5),
          b: parameter,
          initial: parameter,
        }),
      ])
      .optional(),
    variation: z.number().optional(),
  })
  .refine(({ action, base, variation }) => {
    if (action.kind !== 'compare') return !base && variation === undefined
    return 'sample' in action
      ? base?.kind === 'normal' && sampleSize.safeParse(variation ?? action.sample).success
      : base?.kind === 'ode' && parameter.safeParse(variation ?? action.initial).success
  })
export type SavedHelp = z.infer<typeof savedHelp>
export const walkthrough=z.strictObject({
 title,
 steps:z.array(z.strictObject({
  how:z.string().trim().min(1).max(900),
  why:z.string().trim().min(1).max(900),
  at:z.number().min(-10000).max(10000).optional(),
  target:z.int().positive().max(10).optional(),
  mark:z.int().positive().max(48).optional(),
  held:z.literal(true).optional(),
 })).min(1).max(6)
})
export type Walkthrough=z.infer<typeof walkthrough>
export const insight = z.strictObject({title,body:prose})
export const referenceSection = z.strictObject({
  id: id.optional(),
  heading: title.optional(),
  body: z.string().trim().min(1).max(4000),
})
export type ReferenceSection = z.infer<typeof referenceSection>
export const referenceSheet = z
  .strictObject({
    title,
    sections: z.array(referenceSection).min(1).max(24),
  })
  .refine((r) => JSON.stringify(r.sections).length <= 16000)
export type ReferenceSheet = z.infer<typeof referenceSheet>
export const documentRef = z
  .strictObject({
    sourceId: id.optional(),
    file: z.union([z.string().trim().min(1).max(280), z.int().min(0).max(importLimits.files - 1)]).optional(),
    page: z.int().min(1).max(2000).optional(),
    title: title.optional(),
  })
  .refine((d) => d.sourceId !== undefined || d.file !== undefined)
export type DocumentRef = z.infer<typeof documentRef>
export const anchorTarget = z.union([
  z.enum(['step', 'a', 'b', 'initial', 'cutoff', 'sample', 'tail', 'control']),
  z.int().min(1).max(24),
  id,
])
export type AnchorTarget = z.infer<typeof anchorTarget>
export const moduleAnchor = z.strictObject({
  moduleId: id.optional(),
  target: anchorTarget.optional(),
  mark: z.int().min(1).max(48).optional(),
  label: title.optional(),
})
export type ModuleAnchor = z.infer<typeof moduleAnchor>
export const moduleUpdate = z
  .strictObject({
    moduleId: id,
    title: title.optional(),
    tool: activity.optional(),
    walkthrough: walkthrough.optional(),
    sections: z.array(referenceSection).min(1).max(24).optional(),
    appendSections: z.array(referenceSection).min(1).max(12).optional(),
    page: z.int().min(1).max(2000).optional(),
    // Replace single Beat blocks in place, named by stage id and block id (or 1-based position).
    // Far quicker than resending the whole Beat for a small change.
    blocks: z
      .array(z.strictObject({ stage: id, block: z.union([id, z.int().min(1).max(8)]), with: beatBlock }))
      .min(1)
      .max(4)
      .optional(),
  })
  .refine(
    (u) =>
      u.blocks !== undefined ||
      u.title !== undefined ||
      u.tool !== undefined ||
      u.walkthrough !== undefined ||
      u.sections !== undefined ||
      u.appendSections !== undefined ||
      u.page !== undefined,
  )
export type ModuleUpdate = z.infer<typeof moduleUpdate>
export const moduleNote = z.strictObject({
  id,
  question: z.string().max(4000).optional(),
  text: z.string().max(16000),
  spoiler: z.string().max(16000).optional(),
  target: anchorTarget.optional(),
  mark: z.int().min(1).max(48).optional(),
  label: title.optional(),
  move: z.enum(['continue', 'retry', 'park']).optional(),
  parkId: id.optional(),
  createdAt: z.int().nonnegative(),
  dismissed: z.boolean().optional(),
})
export type ModuleNote = z.infer<typeof moduleNote>
// One message in a module's own chat. The learner's text is only what they typed; any context
// (the module, the part they pointed at) travels separately and is never written into it.
export const chatMessage = z.strictObject({
  from: z.enum(['learner', 'teacher']),
  text: z.string().max(8000),
  // What the learner pointed at when asking, shown as a small label, e.g. "Derivation, line 2".
  about: z.string().max(200).optional(),
  // The teacher's original text when part of it was held back as a spoiler.
  spoiler: z.string().max(8000).optional(),
  at: z.int().nonnegative(),
})
export type ChatMessage = z.infer<typeof chatMessage>
export const chatLimit = 80
export const moduleFrame = z.strictObject({
  x: z.number().min(0).max(0.95),
  y: z.number().min(0).max(0.95),
  w: z.number().min(0.18).max(1),
  h: z.number().min(0.18).max(1),
})
export type ModuleFrame = z.infer<typeof moduleFrame>
export const moduleIntro = z.strictObject({
  text: z.string().max(4000),
  spoiler: z.string().max(4000).optional(),
  dismissed: z.boolean().optional(),
})
export type ModuleIntro = z.infer<typeof moduleIntro>
const moduleBase = {
  id,
  open: z.boolean(),
  minimized: z.boolean().optional(),
  role: z.enum(['primary', 'detour', 'saved-detour']).optional(),
  originModuleId: id.optional(),
  originLabel: title.optional(),
  // A fresh copy opened from a saved item. It is practice: it never records evidence or moves the path.
  savedId: id.optional(),
  frame: moduleFrame.optional(),
  intro: moduleIntro.optional(),
  title,
  topicId: id.optional(),
  createdAt: z.int().nonnegative(),
  origin: z.enum(['local', 'agent', 'folder']),
  refs: z.array(reference).max(8),
  library: z.boolean().optional(),
  sourceIds: z.array(id).max(importLimits.files).optional(),
  notes: z.array(moduleNote).max(16),
  chat: z.array(chatMessage).max(chatLimit).optional(),
  entryIndex: z.int().min(0).max(499).optional(),
}
export const workspaceModule = z.discriminatedUnion('kind', [
  z
    .strictObject({ ...moduleBase, kind: z.literal('activity'), tool: activity, work })
    .refine((m) => workMatchesTool(m.tool, m.work)),
  z
    .strictObject({
      ...moduleBase,
      kind: z.literal('walkthrough'),
      walkthrough,
      part: z.int().min(0).max(5),
      // Optional paired visual (canvas/plot/ode/diagram) shown inside the same card so it gets full room.
      companion: activity.optional(),
      companionWork: work.optional(),
    })
    .refine((m) => !m.companion || !m.companionWork || workMatchesTool(m.companion, m.companionWork)),
  z.strictObject({
    ...moduleBase,
    kind: z.literal('reference'),
    sections: z.array(referenceSection).min(1).max(24),
    // The one desk module that lists the subject's bank entries. Absent on ordinary sheets.
    bankModule: z.literal(true).optional(),
  }),
  z.strictObject({
    ...moduleBase,
    kind: z.literal('document'),
    sourceId: id,
    page: z.int().min(1).max(2000),
    zoom: z.number().min(0.5).max(3),
  }),
])
export type WorkspaceModule = z.infer<typeof workspaceModule>
// A learner-saved definition. It keeps what the item is, never the work done in it,
// so reopening starts a fresh copy. The learner owns the name; teacher replies cannot change it.
const savedBase = {
  id,
  name: title,
  savedAt: z.int().nonnegative(),
  from: id.optional(),
  topicId: id.optional(),
  origin: z.enum(['local', 'agent', 'folder']),
  refs: z.array(reference).max(8),
  library: z.boolean().optional(),
  sourceIds: z.array(id).max(importLimits.files).optional(),
  // The module's chat travels with it, so reopening a saved item keeps the conversation.
  chat: z.array(chatMessage).max(chatLimit).optional(),
}
export const savedArtifact = z.discriminatedUnion('kind', [
  z.strictObject({ ...savedBase, kind: z.literal('activity'), tool: activity }),
  z.strictObject({ ...savedBase, kind: z.literal('walkthrough'), walkthrough, companion: activity.optional() }),
  z.strictObject({ ...savedBase, kind: z.literal('reference'), sections: z.array(referenceSection).min(1).max(24) }),
])
export type SavedArtifact = z.infer<typeof savedArtifact>
export const savedLimit = 150
// Learner-sized desk proportions. `main` is the primary column's share of the width between
// the left and right columns; `sides` are relative shares for stacked side cards in order.
// Bounded, and dropped when out of bounds: a cosmetic size must never keep a subject from opening.
export const deskSideLimit = 8
export const deskSplit = z.strictObject({
  main: z.number().min(0).max(1).optional(),
  sides: z.array(z.number().min(0).max(1)).max(deskSideLimit).optional(),
})
export type DeskSplit = z.infer<typeof deskSplit>
export const workspace = z
  .strictObject({
    modules: z.array(workspaceModule).max(80),
    // Older subjects stored a split-tree layout. Nothing reads it now and the next write drops it,
    // so accept any stored value rather than refuse to open the subject.
    layout: z.unknown().optional(),
    // Chosen divider proportions, reused when cards open, close or arrive. Absent on older subjects.
    split: deskSplit.optional().catch(undefined),
    focused: id.optional(),
    status: z.string().max(1000).optional(),
    // Set once the one-time legacy pin-card migration has run, so it never re-evaluates
    // and tucks a card a learner added later. Absent on older or fresh subjects.
    bankFold: z.literal(1).optional(),
  })
  .refine((w) => new Set(w.modules.map((m) => m.id)).size === w.modules.length)
export type Workspace = z.infer<typeof workspace>
export type CanvasLayout = 'center' | 'split' | 'visual-focus'
export type TeacherReply = {
  walkthrough?:Walkthrough
  insight?: z.infer<typeof insight>
  reference?: ReferenceSheet
  document?: DocumentRef
  updateModule?: ModuleUpdate
  anchor?: ModuleAnchor
  move?: 'continue' | 'retry' | 'park'
  overview?: OverviewPatch
  struggle?: StrugglePatch
  profile?: ProfilePatch
  park?: ParkRequest
  pathStep?: string
  spoiler?: string
  layout?: CanvasLayout
  text: string
  tool?: Activity
  plan?: Proposal
  recall?: z.infer<typeof recall>
  explanation?: Explanation
  visualUnavailable?: true
}
export function workMatchesTool(tool: Activity | undefined, work: Work): boolean {
  if (tool?.kind === 'cards' && !tool.cards[work.index]) return false
  if (tool?.kind === 'steps' && !tool.steps[work.index]) return false
  if (work.node !== undefined && (tool?.kind !== 'diagram' || !tool.nodes[work.node - 1])) return false
  if (
    work.value !== undefined &&
    ((tool?.kind === 'canvas' && (work.value < tool.control.min || work.value > tool.control.max)) ||
      (tool?.kind === 'beat' && (!tool.control || work.value < tool.control.min || work.value > tool.control.max)) ||
      (tool?.kind !== 'canvas' && tool?.kind !== 'beat'))
  )
    return false
  if (work.beat && (tool?.kind !== 'beat' || work.beat.stage >= tool.stages.length)) return false
  if (!work.params) return true
  const [a, b, x] = work.params
  if (tool?.kind === 'plot') return plot.safeParse({ ...tool, a, b, x }).success
  return tool?.kind === 'ode' && activity.safeParse({ ...tool, a, b, initial: x }).success
}
const entry = z
  .strictObject({
    question: z.string().max(4000),
    insight:insight.optional(),
    walkthrough:walkthrough.optional(),
    methodPart:z.int().min(0).max(5).optional(),
    methodClosed:z.boolean().optional(),
    requestedMethod:z.literal(true).optional(),
    followUp:z.enum(['retry','continue']).optional(),
    annotation:z.string().max(4000).optional(),
    // The learner kept this lesson note back from the teacher (ADR 0014).
    annotationPrivate:z.literal(true).optional(),
    // App-owned provenance, separate from teacher output and visible work.
    checkIn:z.literal(true).optional(),
    boardAt:z.int().min(0).max(499).optional(),
    position:work.omit({input:true,shown:true,responses:true}).optional(),
    continuation:z.string().max(96).optional(),
    savedDirection:z.string().max(4000).optional(),
    savedQuestion:z.string().max(4000).optional(),
    spoiler: z.string().max(16000).optional(),
    parkId: id.optional(),
    help: savedHelp.optional(),
    visualUnavailable: z.literal(true).optional(),
    sentWork: z.string().max(500).optional(),
    // A lookup the bank answered here, never a teacher turn. `bankId` finds the live
    // entry for a later render; the snapshot keeps the words the learner saw once that
    // entry is edited away or removed. Its presence marks the entry as a bank answer.
    bankId: id.optional(),
    bankAnswer: z
      .strictObject({
        title: z.string().trim().min(1).max(120),
        body: z.string().trim().min(1).max(4000),
        source: bankSource,
      })
      .optional(),
    text: z.string().max(16000),
    tool: activity.optional(),
    work,
    refs: z.array(reference).max(8),
    origin: z.enum(['local', 'agent', 'folder']),
    library: z.boolean().optional(),
    sourceIds: z.array(id).max(importLimits.files).optional(),
    folderKey: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    topicId: id.optional(),
    plan: proposal.optional(),
    recall: recall.optional(),
    model: z.enum(teacherModels).optional(),
  })
  .refine(({ tool: main, work, help, plan }) => {
    if (help && (main || plan)) return false
    return workMatchesTool(help?.action.kind === 'demonstrate' ? help.action.tool : main, work)
  })
export type Entry = z.infer<typeof entry>
const thread = z
  .strictObject({
    id,
    name: title,
    entries: z.array(entry).max(500),
    approach:z.enum(['explain','practice']).optional(),
    returnTo:z.strictObject({
      current:z.int().min(0).max(499),activeHelp:z.int().min(0).max(499).optional(),
      draft:z.string().max(4000),nextDraft:z.string().max(4000).optional(),
      scroll:z.number().nonnegative().optional()
    }).optional(),
    activeHelp: z.int().min(0).max(499).optional(),
    current: z.int().min(0).max(499),
    draft: z.string().max(4000),
    nextDraft: z.string().max(4000).optional(),
  })
  .refine(
    (t) =>
      (!t.returnTo || (!!t.entries[t.returnTo.current] && !t.entries[t.returnTo.current]?.help &&
       (t.returnTo.activeHelp===undefined||t.entries[t.returnTo.activeHelp]?.help?.at===t.returnTo.current))) &&
      !!t.entries[t.current] &&
      !t.entries[t.current]?.help &&
      (t.activeHelp === undefined || t.entries[t.activeHelp]?.help?.at === t.current) &&
      t.entries.every((e, i) => !e.help || (e.help.at < i && !!t.entries[e.help.at]?.tool)),
  )
// How this subject's desk looks and moves. Every field is optional and absent means today's
// behaviour, so a subject saved before accessibility existed parses unchanged.
export const access = z
  .strictObject({
    textSize: z.enum(['standard', 'large', 'larger']).optional(),
    spacing: z.enum(['standard', 'roomy']).optional(),
    measure: z.enum(['standard', 'narrow']).optional(),
    lineFocus: z.boolean().optional(),
    motion: z.enum(['system', 'reduced']).optional(),
    // False hides clocks, timers and time estimates; true and absent both show them.
    clock: z.boolean().optional(),
  })
  .optional()
export type Access = NonNullable<z.infer<typeof access>>

// Dev-only visual check notes. Absent on every normal subject; optional so saved
// subjects written before the review harness existed still parse unchanged.
export const visualCheckStatus = z.enum(['looks-right', 'needs-work', 'broken', 'cant-test'])
export type VisualCheckStatus = z.infer<typeof visualCheckStatus>
export const visualCheckNote = z.strictObject({
  status: visualCheckStatus.optional(),
  text: z.string().max(4000),
  at: z.int().nonnegative(),
  // Indexes of checklist steps ticked in the first visual check; read so older notes still parse.
  checked: z.array(z.int().nonnegative().max(31)).max(32).optional(),
  // The check revision this status was given on. A higher revision asks for a retest.
  rev: z.int().nonnegative().max(9999).optional(),
})
export type VisualCheckNote = z.infer<typeof visualCheckNote>
export const visualCheckReview = z.strictObject({
  version: z.string().trim().min(1).max(80),
  notes: z.record(id, visualCheckNote),
  doneAt: z.int().nonnegative().optional(),
})
export type VisualCheckReview = z.infer<typeof visualCheckReview>
export const subject = z
  .strictObject({
    version: z.literal(1),
    id,
    name: title,
    goal: z.string().max(500),
    deadline: z.string().max(10),
    sources: z.array(storedMaterial).max(importLimits.files),
    topics: z.array(title).max(60),
    threads: z.array(thread).min(1).max(100),
    active: id,
    journey: journey.optional(),
    calibrating: z.boolean().optional(),
    evidence: z.array(evidenceRecord).max(4000).optional(),
    keyDisputes: z.array(keyDispute).max(200).optional(),
    pendingHelp: pendingHelp.optional(),
    overview: overview.optional(),
    struggles: z.array(struggle).max(40).optional(),
    slipDismissals: z.array(slipDismissal).max(7).optional(),
    parked: z.array(parked).max(30).optional(),
    workspace: workspace.optional(),
    saved: z.array(savedArtifact).max(savedLimit).optional(),
    // The bank has its own cap, separate from saved items (ADR 12, conflict 6).
    bank: z.array(bankEntry).max(2000).optional(),
    // The learner's picked exam sheet, in their order. Absent until they save one.
    sheet: z
      .strictObject({
        entryIds: z.array(id).max(120),
        updatedAt: z.int().nonnegative(),
      })
      .optional(),
    // The review queue's own state: deferrals only. Absent on subjects saved before it.
    review: reviewQueue.optional(),
    // Turning packs on narrows the teacher's prompt vocabulary to what the subject needs.
    packs: z.array(packId).max(packId.options.length).optional(),
    interview: interviewData.optional(),
    // The class's own conventions. Absent on subjects saved before there was a contract.
    contract: classContract.optional(),
    // The sitting in progress, or the last one's kept work and post-sitting stages.
    // Absent on subjects saved before sittings existed. Stored sitting validation is strict;
    // the load-side helper below quarantines a future or corrupt sitting instead of deleting it.
    sitting: sittingRun.optional(),
    // Which methods or items the learner confused in mixed sets. Never evidence. Stored log
    // validation is strict; the load-side helper salvages valid records individually.
    discrimination: z.array(discriminationRecord).max(maxDiscrimination).optional(),
    // Look and motion choices for this subject only. Absent keeps today's desk exactly.
    access,
    // Developer review notes for the dev-only visual check subject. Absent on normal subjects.
    visualCheck: visualCheckReview.optional(),
    // A draft from the removed writing desk (ADR 0014). Kept so older saves parse; never shown
    // or sent to the teacher.
    writing: writingDraft.optional(),
    // Saved reader highlights, cards and quotes. Absent on subjects saved before they existed.
    clips: z.array(readerClip).max(writingLimits.clips).optional(),
    // Questions from the learner's practice exams, each with a suggested or kept key
    // (ADR 0017). Absent on subjects saved before practice exams existed.
    examQuestions: z.array(examQuestion).max(maxExamQuestions).optional(),
  })
  .refine(
    (s) =>
      s.threads.some((t) => t.id === s.active) &&
      new Set((s.saved ?? []).map((i) => i.id)).size === (s.saved ?? []).length &&
      new Set((s.bank ?? []).map((e) => e.id)).size === (s.bank ?? []).length &&
      new Set((s.clips ?? []).map((c) => c.id)).size === (s.clips ?? []).length &&
      new Set((s.examQuestions ?? []).map((q) => q.id)).size === (s.examQuestions ?? []).length &&
      new Set(s.sheet?.entryIds ?? []).size === (s.sheet?.entryIds ?? []).length &&
      new Set((s.review?.deferred ?? []).map((d) => d.item)).size === (s.review?.deferred ?? []).length &&
      new Set((s.packs ?? [])).size === (s.packs ?? []).length &&
      new Set((s.keyDisputes ?? []).map((d) => d.id)).size === (s.keyDisputes ?? []).length &&
      new Set((s.slipDismissals ?? []).map((d) => d.slip)).size === (s.slipDismissals ?? []).length &&
      new Set(s.threads.map((t) => t.id)).size === s.threads.length &&
      new Set(s.sources.map((t) => t.id)).size === s.sources.length,
  )
export type Subject = z.infer<typeof subject>
export type StudyThread = Subject['threads'][number]

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export type ParsedSubjectForLoad = {
  data: Subject
  quarantined?: { sitting?: unknown }
}

/**
 * Load a stored subject without silently deleting the parts a newer version may still own.
 * A clean subject takes the strict parse directly. Otherwise only three known recoveries
 * apply: salvage valid discrimination records (newest 500), omit only an impossible exam
 * date while keeping the rest of the class contract, and quarantine a sitting that fails
 * validation so the caller can carry it forward on unrelated saves. Everything else stays
 * strict and still throws.
 */
export function parseSubjectForLoad(raw: unknown): ParsedSubjectForLoad {
  const direct = subject.safeParse(raw)
  if (direct.success) return { data: direct.data, quarantined: undefined }
  if (!isPlainRecord(raw)) return { data: subject.parse(raw), quarantined: undefined }
  const sanitized: Record<string, unknown> = { ...raw }

  if (Array.isArray(raw.discrimination)) {
    sanitized.discrimination = raw.discrimination
      .flatMap((entry) => {
        const parsed = discriminationRecord.safeParse(entry)
        return parsed.success ? [parsed.data] : []
      })
      .slice(-maxDiscrimination)
  } else if (raw.discrimination !== undefined) {
    sanitized.discrimination = []
  }

  if (
    isPlainRecord(raw.contract) &&
    isPlainRecord(raw.contract.exam) &&
    !examDay.safeParse(raw.contract.exam.date).success
  ) {
    const { date: _date, ...exam } = raw.contract.exam
    const { exam: _exam, ...contract } = raw.contract
    sanitized.contract = Object.keys(exam).length ? { ...contract, exam } : contract
  }

  let quarantined: { sitting?: unknown } | undefined
  if (raw.sitting !== undefined && !sittingRun.safeParse(raw.sitting).success) {
    delete sanitized.sitting
    quarantined = { sitting: raw.sitting }
  }

  return { data: subject.parse(sanitized), quarantined }
}
// Which signed CLI the host starts: Antigravity's own install or the managed copy, or the
// learner's Claude Code or Codex (ADR 15).
export type Install = 'local' | 'managed' | 'claude' | 'codex'
export type Connection = 'missing' | 'incompatible' | 'signedOut' | 'quota' | 'ready'
export type Share = {
  check?: string
  thread: string
  entryCount: number
  id: string
  revision: number
  install: Install
  refs: Reference[]
  focus: string
  model: TeacherModel
  catalog: boolean
  previous: boolean
  proposal: boolean
  since?: number
  folder?: boolean
  // Absent keeps the whole prompt; [] selects core only.
  packs?: PackId[]
  // The class conventions travel as their own bounded field, outside the brief.
  classContract?: TeacherClassContract
  // The learner's notes, bounded by the app and checked again by the host (ADR 0014).
  learnerNotes?: TeacherNotes
  brief?: string
  interview?: 'proposal' | 'mock' | 'score' | 'story'
}
// One practice-exam read (ADR 0017): the subject, the chosen file and its page text, and
// nothing else. The host checks the file is the subject's own and bounds every page.
export type ExamShare = {
  id: string
  revision: number
  install: Install
  model: TeacherModel
  exam: { source: string; pages: { page: number; text: string }[] }
}
export interface StudioPort {
  folder?: FolderPort
  list(): Promise<{ id: string; name: string }[]>
  load(id: string): Promise<{ revision: number; data: Subject }>
  save(data: Subject, revision: number): Promise<number>
  findMaterials(id: string, query: string): Promise<Reference[]>
  readMaterial(id: string, source: string, from: number, query: string): Promise<LocatedPassage[]>
  setup(install: Install, action: 'check' | 'install' | 'login' | 'terms'): Promise<Connection>
  preview(share: Share): Promise<string>
  teach(share: Share, approved: string, onStatus?: (stage: string) => void): Promise<string>
  cancel(): Promise<void>
  // A quick question in a module's own chat: a fast model, plain text, streamed as it arrives.
  // It runs beside a lesson turn and never changes the desk.
  previewChat?(share: Share): Promise<string>
  chat?(share: Share, approved: string, onText?: (soFar: string) => void): Promise<string>
  cancelChat?(): Promise<void>
  // The teacher reads one practice exam and suggests its questions; the reply is checked again.
  previewExam?(share: ExamShare): Promise<string>
  readExam?(share: ExamShare, approved: string): Promise<string>
  // Asks for a folder, then writes the export's fixed files into one subfolder there. Resolves
  // to the folder written, or null when the learner cancels the picker.
  exportSubject?(folder: string, files: { name: string; text: string }[]): Promise<string | null>
  loadProfile?(): Promise<LearnerProfile>
  saveProfile?(profile: LearnerProfile): Promise<void>
}
