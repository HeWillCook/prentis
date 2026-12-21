import { z } from 'zod'
import {
  commands,
  createActivityModule,
  ensureWorkspace,
  maxBankEntries,
  newSubject,
  withWorkspace,
  type CommandId,
} from '../app'
import {
  beat,
  type Beat,
  type StudioPort,
  type Subject,
  type VisualCheckNote,
  type VisualCheckReview,
  type VisualCheckStatus,
} from '../contracts'
import { exampleBank } from './exampleBank'
import { exampleLab } from './exampleLab'

// The dev-only visual check: one card on the desk of a dev subject that walks the learner
// through every change that needs human eyes. Each check carries a revision. A rating counts
// for the revision it was given on, so bumping `rev` after a fix puts that check back in the
// queue while every other rating stays. Nothing here ever asks the teacher.

export const VISUAL_CHECK_SUBJECT_NAME = 'Prentis visual check'
export const VISUAL_CHECK_SUBJECT_ID = 'prentis-visual-check'
export const VISUAL_CHECK_MODULE_ID = 'visual-check'
export const VISUAL_CHECK_COMMAND_ID = 'visual-check'

const text = (max: number) => z.string().trim().min(1).max(max)
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'use lowercase letters, digits and dashes')

const openCommand = z.strictObject({
  command: z
    .string()
    .refine((value): value is CommandId => commands.some((command) => command.id === value), 'unknown command')
    .transform((value) => value as CommandId),
  arg: z.string().max(200).optional(),
  label: text(80),
})

export const visualCheckItem = z.strictObject({
  id: slug,
  rev: z.int().min(1).max(999),
  area: text(40),
  /** New feature, a changed one, or a fix for something the learner flagged. */
  tag: z.enum(['new', 'changed', 'fixed']),
  /** Plain-words headline: what changed. */
  title: text(120),
  /** The learner's own words from the earlier note this check answers. */
  youSaid: text(600).optional(),
  /** What was wrong and what is different now. */
  fix: text(600).optional(),
  why: text(400),
  when: text(300),
  steps: z.array(text(240)).min(1).max(8),
  expect: z.array(text(240)).min(1).max(6),
  example: exampleLab.optional(),
  /** Visible text the example must show on its first render (a test enforces it). */
  targets: z.array(text(80)).max(8).optional(),
  open: openCommand.optional(),
})
export type VisualCheckItem = z.infer<typeof visualCheckItem>

const contentSchema = z
  .strictObject({
    version: text(80),
    title: text(80),
    intro: text(600),
    seedExampleBank: z.boolean().optional(),
    checks: z.array(visualCheckItem).min(1).max(80),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>()
    value.checks.forEach((check, index) => {
      if (seen.has(check.id)) {
        ctx.addIssue({ code: 'custom', path: ['checks', index, 'id'], message: `duplicate id ${check.id}` })
      }
      seen.add(check.id)
      if ((check.youSaid === undefined) !== (check.fix === undefined)) {
        ctx.addIssue({ code: 'custom', path: ['checks', index], message: 'youSaid and fix go together' })
      }
      if (check.tag === 'fixed' && !check.fix) {
        ctx.addIssue({ code: 'custom', path: ['checks', index, 'fix'], message: 'a fixed check says what changed' })
      }
      if (check.targets?.length && !check.example) {
        ctx.addIssue({ code: 'custom', path: ['checks', index, 'targets'], message: 'targets need an example' })
      }
    })
  })
export type VisualCheckContent = z.infer<typeof contentSchema>

export type VisualCheckLoad =
  | { ok: true; content: VisualCheckContent }
  | { ok: false; issues: string[] }

export function parseVisualCheckContent(raw: unknown): VisualCheckLoad {
  const parsed = contentSchema.safeParse(raw)
  if (parsed.success) return { ok: true, content: parsed.data }
  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
  }
}

export function parseVisualCheckJson(raw: string): VisualCheckLoad {
  try {
    return parseVisualCheckContent(JSON.parse(raw))
  } catch (error) {
    return { ok: false, issues: [`not valid JSON: ${error instanceof Error ? error.message : String(error)}`] }
  }
}

export function isVisualCheckModuleId(value: string): boolean {
  return value === VISUAL_CHECK_MODULE_ID
}

// ---- The queue ----------------------------------------------------------------------------

/** todo: never rated. retest: rated on an older revision. rated: rated on this revision. */
export type CheckState = 'todo' | 'retest' | 'rated'

export function checkState(check: VisualCheckItem, note: VisualCheckNote | undefined): CheckState {
  if (!note?.status) return 'todo'
  return (note.rev ?? 0) < check.rev ? 'retest' : 'rated'
}

export function needsYou(check: VisualCheckItem, review: VisualCheckReview | undefined): boolean {
  return checkState(check, review?.notes[check.id]) !== 'rated'
}

export type VisualCheckTally = {
  total: number
  left: number
  byStatus: Record<VisualCheckStatus, number>
}

export function visualCheckTally(
  content: VisualCheckContent,
  review: VisualCheckReview | undefined,
): VisualCheckTally {
  const byStatus: Record<VisualCheckStatus, number> = {
    'looks-right': 0,
    'needs-work': 0,
    broken: 0,
    'cant-test': 0,
  }
  let left = 0
  for (const check of content.checks) {
    const note = review?.notes[check.id]
    if (checkState(check, note) !== 'rated') left += 1
    else if (note?.status) byStatus[note.status] += 1
  }
  return { total: content.checks.length, left, byStatus }
}

/** The next check that still needs you after `fromId`, wrapping around; undefined when none. */
export function nextOpenCheck(
  content: VisualCheckContent,
  review: VisualCheckReview | undefined,
  fromId?: string,
): VisualCheckItem | undefined {
  const checks = content.checks
  const start = fromId ? checks.findIndex((check) => check.id === fromId) : -1
  for (let step = 1; step <= checks.length; step++) {
    const check = checks[(start + step + checks.length) % checks.length]!
    if (check.id !== fromId && needsYou(check, review)) return check
  }
  return undefined
}

// ---- Notes ----------------------------------------------------------------------------------

export type VisualCheckNotePatch = {
  status?: VisualCheckStatus | null
  text?: string
}

/** A status is stamped with the check's revision; a note alone keeps the earlier stamp. */
export function updateVisualCheckNote(
  data: Subject,
  check: Pick<VisualCheckItem, 'id' | 'rev'>,
  patch: VisualCheckNotePatch,
  now: number,
): Subject {
  const review: VisualCheckReview = data.visualCheck ?? { version: '0', notes: {} }
  const previous = review.notes[check.id]
  const textValue = patch.text !== undefined ? patch.text.slice(0, 4000) : (previous?.text ?? '')
  const status =
    patch.status === null ? undefined : patch.status !== undefined ? patch.status : previous?.status
  const rev = patch.status ? check.rev : status ? previous?.rev : undefined
  const notes = { ...review.notes }
  if (!status && !textValue) delete notes[check.id]
  else {
    notes[check.id] = {
      ...(status ? { status } : {}),
      text: textValue,
      at: now,
      ...(rev !== undefined ? { rev } : {}),
    }
  }
  const { doneAt: _doneAt, ...rest } = review
  return { ...data, visualCheck: { ...rest, notes } }
}

export function completeVisualCheck(data: Subject, now: number): Subject {
  const review: VisualCheckReview = data.visualCheck ?? { version: '0', notes: {} }
  return { ...data, visualCheck: { ...review, doneAt: now } }
}

// ---- The subject ----------------------------------------------------------------------------

export function buildVisualCheckBeat(content: VisualCheckContent): Beat {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title: content.title,
    archetype: 'synthesis',
    stages: [
      {
        id: 'bench',
        label: 'Checks',
        blocks: [{ kind: 'explain', title: 'Visual check', steps: [{ say: content.intro }] }],
      },
    ],
  })
}

export function isFolderBackedSubject(data: Subject): boolean {
  return data.sources.some((source) => source.disk !== undefined)
}

export async function folderBackedFor(port: StudioPort, id: string): Promise<boolean> {
  if (!port.folder?.status) return false
  try {
    return (await port.folder.status(id)) !== null
  } catch {
    return true
  }
}

const isOldSectionModule = (id: string) => id.startsWith(`${VISUAL_CHECK_MODULE_ID}-`)

/**
 * Bring the dev subject in line with the content. A new `version` wipes every note and puts
 * the card alone on the desk; the same version keeps notes, and per-check revisions decide
 * what comes back for a retest.
 */
export function reconcileVisualCheckSubject(
  data: Subject,
  content: VisualCheckContent,
  now: number,
): Subject {
  let next = data
  let changed = false
  const fresh = data.visualCheck?.version !== content.version
  if (fresh) {
    next = { ...next, visualCheck: { version: content.version, notes: {} } }
    changed = true
  }
  const built = buildVisualCheckBeat(content)
  const ws = ensureWorkspace(next)
  const current = ws.modules.find((module) => module.id === VISUAL_CHECK_MODULE_ID)
  const upToDate =
    current?.kind === 'activity' &&
    current.tool.kind === 'beat' &&
    JSON.stringify(current.tool) === JSON.stringify(built) &&
    !ws.modules.some((module) => isOldSectionModule(module.id))
  if (!upToDate || fresh) {
    const card = createActivityModule(VISUAL_CHECK_MODULE_ID, built, now, [], 'local')
    next = withWorkspace(next, (workspace) => {
      const others = workspace.modules.filter(
        (module) => module.id !== VISUAL_CHECK_MODULE_ID && !isOldSectionModule(module.id),
      )
      return {
        ...workspace,
        modules: [
          ...(fresh ? others.map(({ minimized: _minimized, ...rest }) => ({ ...rest, open: false })) : others),
          current && !fresh ? { ...card, open: current.open, ...(current.minimized ? { minimized: true } : {}) } : card,
        ],
        ...(fresh ? { focused: VISUAL_CHECK_MODULE_ID } : {}),
      }
    })
    changed = true
  }
  if (fresh && content.seedExampleBank) {
    const bank = next.bank ?? []
    const taken = new Set(bank.map((entry) => entry.id))
    const missing = exampleBank
      .filter((entry) => !taken.has(entry.id))
      .slice(0, Math.max(0, maxBankEntries - bank.length))
    if (missing.length) {
      next = { ...next, bank: [...bank, ...missing] }
      changed = true
    }
  }
  return changed ? next : data
}

export function buildVisualCheckSubject(content: VisualCheckContent, now: number): Subject {
  return reconcileVisualCheckSubject(newSubject(VISUAL_CHECK_SUBJECT_ID, VISUAL_CHECK_SUBJECT_NAME), content, now)
}

function occupied(data: Subject) {
  return isFolderBackedSubject(data) || data.id !== VISUAL_CHECK_SUBJECT_ID || data.name !== VISUAL_CHECK_SUBJECT_NAME
}

export async function ensureVisualCheckSubject(
  port: StudioPort,
  content: VisualCheckContent,
  now: number,
): Promise<{ data: Subject; revision: number; created: boolean; updated: boolean }> {
  const rows = await port.list()
  const match = rows.find((row) => row.id === VISUAL_CHECK_SUBJECT_ID)
  if (!match) {
    const data = buildVisualCheckSubject(content, now)
    const revision = await port.save(data, 0)
    return { data, revision, created: true, updated: false }
  }
  const folderBacked = await folderBackedFor(port, match.id)
  const current = await port.load(match.id)
  if (folderBacked || occupied(current.data)) {
    console.warn(
      `Visual check subject id "${VISUAL_CHECK_SUBJECT_ID}" is occupied by something unexpected; leaving it untouched.`,
    )
    return { data: current.data, revision: current.revision, created: false, updated: false }
  }
  const next = reconcileVisualCheckSubject(current.data, content, now)
  if (next === current.data) return { data: current.data, revision: current.revision, created: false, updated: false }
  const revision = await port.save(next, current.revision)
  return { data: next, revision, created: false, updated: true }
}
