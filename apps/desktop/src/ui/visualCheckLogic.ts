import { z } from 'zod'
import {
  closeModule,
  commands,
  createActivityModule,
  ensureWorkspace,
  maxBankEntries,
  openModule,
  newSubject,
  withWorkspace,
  type CommandId,
} from '../app'
import {
  bankEntry,
  beat,
  beatBlock,
  sliderControl,
  blankWork,
  id,
  type Beat,
  type BeatBlock,
  type BankEntry,
  type BeatStage,
  type StudioPort,
  type Subject,
  type VisualCheckNote,
  type VisualCheckReview,
  type VisualCheckStatus,
  type WorkspaceModule,
} from '../contracts'

// Developer-only visual check harness. This module is reached exclusively through guarded
// dynamic imports in dev; production builds must contain none of these strings or the content.

export const VISUAL_CHECK_SUBJECT_NAME = 'Prentis visual check'
export const VISUAL_CHECK_SUBJECT_ID = 'prentis-visual-check'
export const VISUAL_CHECK_MODULE_ID = 'visual-check'
export const VISUAL_CHECK_COMMAND_ID = 'visual-check'
export const VISUAL_CHECK_DEFAULT_SECTION_ID = 'main'
export const VISUAL_CHECK_DEFAULT_SECTION_TITLE = 'Pages'
export const VISUAL_CHECK_PAGES_PER_SECTION = 8
export const VISUAL_CHECK_TOTAL_PAGES = 160
export const VISUAL_CHECK_MAX_SECTIONS = 20
export const VISUAL_CHECK_MAX_STEPS = 12
export const VISUAL_CHECK_MAX_OPENS = 4
// Module ids must satisfy the contract's 64-character id limit.
export const VISUAL_CHECK_SECTION_ID_MAX =
  64 - `${VISUAL_CHECK_MODULE_ID}-`.length

export type VisualCheckIssue = { path: string; message: string }
export type VisualCheckOpen = { command: CommandId; arg?: string; label?: string }
export type VisualCheckOkPage = {
  kind: 'ok'
  id: string
  title: string
  check: string
  blocks?: BeatBlock[]
  /** The first action, kept for single-action pages. */
  open?: VisualCheckOpen
  /** Every action the page offers, in order (up to four). */
  opens?: VisualCheckOpen[]
  /** Short feature tag shown on the panel and used to group the notes export. */
  area?: string
  /** Where the reviewer has to be to try it, such as a real course rather than this subject. */
  where?: string
  /** A checklist the reviewer ticks one by one, so a long page cannot be half-tested unseen. */
  steps?: string[]
}
export type VisualCheckErrorPage = {
  kind: 'error'
  id: string
  displayId: string
  title: string
  check: string
  issues: VisualCheckIssue[]
}
export type VisualCheckPage = VisualCheckOkPage | VisualCheckErrorPage
export type VisualCheckSection = {
  id: string
  title: string
  // One slider shared by the section's pages, for figures that move (stats, sketch, curve).
  control?: z.infer<typeof sliderControl>
  pages: VisualCheckPage[]
}
// `seedBank` holds entries a page needs, such as a teacher suggestion to keep. They are added
// once per run of a version, only when no entry with that id is in the bank yet.
export type VisualCheckContent = {
  version: string
  title: string
  sections: VisualCheckSection[]
  seedBank?: BankEntry[]
}

const localCommandId = z.string().refine(
  (value): value is CommandId =>
    commands.some((command) => command.id === value && command.uses === 'local'),
  { message: 'Unknown command id or command is not local' },
)

const sectionId = z.string().regex(
  new RegExp(`^[a-zA-Z0-9_-]{1,${VISUAL_CHECK_SECTION_ID_MAX}}$`),
  { message: `Section ids must be 1-${VISUAL_CHECK_SECTION_ID_MAX} letters, numbers, "_" or "-"` },
)

const openSchema = z.strictObject({
  command: localCommandId,
  arg: z.string().trim().min(1).max(300).optional(),
  label: z.string().trim().min(1).max(40).optional(),
})

const pageSchema = z.strictObject({
  id,
  title: z.string().trim().min(1).max(160),
  check: z.string().trim().min(1).max(1200),
  blocks: z.array(beatBlock).min(1).max(9).optional(),
  open: z.union([openSchema, z.array(openSchema).min(1).max(VISUAL_CHECK_MAX_OPENS)]).optional(),
  area: z.string().trim().min(1).max(40).optional(),
  where: z.string().trim().min(1).max(240).optional(),
  steps: z.array(z.string().trim().min(1).max(320)).min(1).max(VISUAL_CHECK_MAX_STEPS).optional(),
})

const envelopeSchema = z
  .strictObject({
    version: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(300),
    sections: z.array(z.unknown()).min(1).max(VISUAL_CHECK_MAX_SECTIONS).optional(),
    pages: z.array(z.unknown()).min(1).max(VISUAL_CHECK_PAGES_PER_SECTION).optional(),
    seed: z.strictObject({ bank: z.array(bankEntry).min(1).max(20) }).optional(),
  })
  .refine((value) => (value.sections !== undefined) !== (value.pages !== undefined), {
    message: 'Provide either sections or legacy pages.',
  })

const sectionSchema = z.strictObject({
  id: sectionId,
  title: z.string().trim().min(1).max(160),
  control: sliderControl.optional(),
  pages: z.array(z.unknown()).min(1).max(VISUAL_CHECK_PAGES_PER_SECTION),
})

const clip = (text: string, max: number) => (text.length <= max ? text : text.slice(0, max).trimEnd())

function issuesOf(error: z.ZodError, prefix?: string): VisualCheckIssue[] {
  return error.issues.map((issue) => {
    const path = issue.path.map(String)
    const full = prefix ? [prefix, ...path] : path
    return {
      path: full.length ? full.join('.') : (prefix ?? 'page'),
      message: issue.message,
    }
  })
}

function issueText(issues: VisualCheckIssue[]) {
  return issues.map((issue) => `- \`${issue.path}\`: ${issue.message}`).join('\n')
}

function invalidContent(title: string, issues: VisualCheckIssue[]): VisualCheckContent {
  return {
    version: 'invalid',
    title,
    sections: [
      {
        id: 'content',
        title: 'Invalid content',
        pages: [
          {
            kind: 'error',
            id: 'content',
            displayId: 'content',
            title: 'Invalid content file',
            issues,
            check: `Invalid content file:\n\n${issueText(issues)}`,
          },
        ],
      },
    ],
  }
}

function rawField(raw: unknown, key: string): string | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const value = (raw as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : undefined
}

function uniqueId(
  base: string,
  seen: Set<string>,
  start: number,
  max = 64,
): string {
  let candidate = base
  let suffix = start
  while (seen.has(candidate)) {
    const tail = `-${suffix++}`
    candidate = `${clip(base, Math.max(1, max - tail.length))}${tail}`
  }
  seen.add(candidate)
  return candidate
}

function errorPage(
  raw: unknown,
  index: number,
  issues: VisualCheckIssue[],
  seen: Set<string>,
): VisualCheckErrorPage {
  const rawId = rawField(raw, 'id')?.trim()
  const displayId = rawId || `page-${index + 1}`
  const base = rawId && id.safeParse(rawId).success ? rawId : `invalid-page-${index + 1}`
  const pageId = uniqueId(base, seen, index + 1)
  const rawTitle = rawField(raw, 'title')?.trim()
  return {
    kind: 'error',
    id: pageId,
    displayId,
    title: clip(rawTitle ? `Invalid page: ${rawTitle}` : `Invalid page ${index + 1}`, 160),
    issues,
    check: `Invalid page \`${displayId}\`:\n\n${issueText(issues)}`,
  }
}

function errorSection(
  raw: unknown,
  index: number,
  issues: VisualCheckIssue[],
  seenSections: Set<string>,
  seenPages: Set<string>,
): VisualCheckSection {
  const rawId = rawField(raw, 'id')?.trim()
  const rawTitle = rawField(raw, 'title')?.trim()
  const displayId = rawId || `section-${index + 1}`
  const sectionId = uniqueId(
    `invalid-section-${index + 1}`,
    seenSections,
    index + 1,
    VISUAL_CHECK_SECTION_ID_MAX,
  )
  const pageId = uniqueId(`section-error-${index + 1}`, seenPages, index + 1)
  return {
    id: sectionId,
    title: clip(rawTitle ? `Invalid section: ${rawTitle}` : `Invalid section ${index + 1}`, 160),
    pages: [
      {
        kind: 'error',
        id: pageId,
        displayId,
        title: clip(rawTitle ? `Invalid section: ${rawTitle}` : `Invalid section ${index + 1}`, 160),
        issues,
        check: `Invalid section \`${displayId}\`:\n\n${issueText(issues)}`,
      },
    ],
  }
}

function parsePages(rawPages: unknown[], seen: Set<string>): VisualCheckPage[] {
  const pages: VisualCheckPage[] = []
  rawPages.forEach((rawPage, index) => {
    const parsed = pageSchema.safeParse(rawPage)
    if (!parsed.success) {
      pages.push(errorPage(rawPage, index, issuesOf(parsed.error), seen))
      return
    }
    const page = parsed.data
    if (seen.has(page.id)) {
      pages.push(
        errorPage(
          rawPage,
          index,
          [{ path: 'id', message: `Duplicate page id "${page.id}". Page ids must be unique.` }],
          seen,
        ),
      )
      return
    }
    const blockIds = (page.blocks ?? [])
      .map((block) => ('id' in block ? block.id : undefined))
      .filter((value): value is string => !!value)
    if (new Set(blockIds).size !== blockIds.length) {
      pages.push(
        errorPage(
          rawPage,
          index,
          [{ path: 'blocks', message: 'Block ids must be unique within a page.' }],
          seen,
        ),
      )
      return
    }
    seen.add(page.id)
    const opens = (page.open === undefined ? [] : Array.isArray(page.open) ? page.open : [page.open]) as VisualCheckOpen[]
    pages.push({
      kind: 'ok',
      id: page.id,
      title: page.title,
      check: page.check,
      ...(page.blocks ? { blocks: page.blocks } : {}),
      ...(opens.length ? { open: opens[0]!, opens } : {}),
      ...(page.area ? { area: page.area } : {}),
      ...(page.where ? { where: page.where } : {}),
      ...(page.steps ? { steps: page.steps } : {}),
    })
  })
  return pages
}

export function parseVisualCheckContent(raw: unknown): VisualCheckContent {
  if (typeof raw === 'string') return parseVisualCheckJson(raw)
  const envelope = envelopeSchema.safeParse(raw)
  if (!envelope.success) {
    return invalidContent('Invalid visual check', issuesOf(envelope.error))
  }
  const seenPages = new Set<string>()
  const seenSections = new Set<string>()
  const seedBank = envelope.data.seed?.bank
  const seed = seedBank ? { seedBank } : {}
  if (!envelope.data.sections) {
    const pages = parsePages(envelope.data.pages ?? [], seenPages)
    return {
      version: envelope.data.version,
      title: envelope.data.title,
      ...seed,
      sections: [
        {
          id: VISUAL_CHECK_DEFAULT_SECTION_ID,
          title: VISUAL_CHECK_DEFAULT_SECTION_TITLE,
          pages,
        },
      ],
    }
  }
  const totalPages = envelope.data.sections.reduce<number>((total, rawSection) => {
    if (!rawSection || typeof rawSection !== 'object' || Array.isArray(rawSection)) return total
    const pages = (rawSection as Record<string, unknown>).pages
    return total + (Array.isArray(pages) ? pages.length : 0)
  }, 0)
  if (totalPages > VISUAL_CHECK_TOTAL_PAGES) {
    return invalidContent('Invalid visual check', [
      {
        path: 'sections',
        message: `At most ${VISUAL_CHECK_TOTAL_PAGES} pages are allowed in total.`,
      },
    ])
  }
  const sections: VisualCheckSection[] = []
  envelope.data.sections.forEach((rawSection, index) => {
    const parsed = sectionSchema.safeParse(rawSection)
    if (!parsed.success) {
      sections.push(
        errorSection(
          rawSection,
          index,
          issuesOf(parsed.error, `sections.${index}`),
          seenSections,
          seenPages,
        ),
      )
      return
    }
    const section = parsed.data
    if (seenSections.has(section.id)) {
      sections.push(
        errorSection(
          rawSection,
          index,
          [
            {
              path: `sections.${index}.id`,
              message: `Duplicate section id "${section.id}". Section ids must be unique.`,
            },
          ],
          seenSections,
          seenPages,
        ),
      )
      return
    }
    seenSections.add(section.id)
    sections.push({
      id: section.id,
      title: section.title,
      ...(section.control ? { control: section.control } : {}),
      pages: parsePages(section.pages, seenPages),
    })
  })
  return { version: envelope.data.version, title: envelope.data.title, sections, ...seed }
}

export function parseVisualCheckJson(raw: string): VisualCheckContent {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    return invalidContent('Invalid visual check JSON', [
      { path: 'json', message: error instanceof Error ? error.message : 'Could not parse JSON.' },
    ])
  }
  return parseVisualCheckContent(parsed)
}

export function visualCheckModuleId(sectionIdValue: string): string {
  return `${VISUAL_CHECK_MODULE_ID}-${clip(sectionIdValue, VISUAL_CHECK_SECTION_ID_MAX)}`
}

export function isVisualCheckModuleId(value: string): boolean {
  return value === VISUAL_CHECK_MODULE_ID || value.startsWith(`${VISUAL_CHECK_MODULE_ID}-`)
}

export function visualCheckPages(content: VisualCheckContent): VisualCheckPage[] {
  return content.sections.flatMap((section) => section.pages)
}

function chunks(text: string, limit = 1200, max = 10): string[] {
  const out: string[] = []
  let rest = text.trim()
  while (rest.length > limit && out.length < max - 1) {
    let cut = rest.lastIndexOf('\n', limit)
    if (cut < limit / 2) cut = rest.lastIndexOf(' ', limit)
    if (cut < limit / 2) cut = limit
    const part = rest.slice(0, cut).trim()
    if (part) out.push(part)
    rest = rest.slice(cut).trim()
  }
  if (rest) out.push(clip(rest, limit))
  return out.length ? out : ['(empty)']
}

function noteBlocks(text: string): BeatBlock[] {
  return chunks(text).map((chunk) => ({ kind: 'note', text: chunk }) as BeatBlock)
}

export function buildVisualCheckSectionBeat(
  section: VisualCheckSection,
  position?: { index: number; count: number },
): Beat {
  const stages: BeatStage[] = section.pages.map((page) => {
    const notes = noteBlocks(page.check).slice(0, 10)
    const blocks: BeatBlock[] =
      page.kind === 'ok'
        ? [...notes, ...(page.blocks ?? [])].slice(0, 10)
        : notes
    return {
      id: page.id,
      label: clip(page.title.trim() || page.id, 160),
      blocks,
    }
  })
  // The existing Beat contract rejects a Beat made only of notes. An open/check-only page
  // still has to render, so its note becomes a one-step explanation instead.
  if (stages.length > 0 && !stages.some((stage) => stage.blocks.some((block) => block.kind !== 'note'))) {
    const first = stages[0]!
    const firstBlock = first.blocks[0]
    const say = firstBlock && firstBlock.kind === 'note' ? firstBlock.text : first.label
    stages[0] = {
      ...first,
      blocks: [{ kind: 'explain', title: 'Check', steps: [{ say }] }, ...first.blocks.slice(1)],
    }
  }
  const name = section.title.trim() || section.id
  const title = clip(
    position && position.count > 1
      ? `Visual check ${position.index + 1}/${position.count} · ${name}`
      : `Visual check · ${name}`,
    300,
  )
  const draft = {
    kind: 'beat' as const,
    version: 1 as const,
    title,
    archetype: 'synthesis' as const,
    ...(section.control ? { control: section.control } : {}),
    stages,
  }
  const parsed = beat.safeParse(draft)
  if (parsed.success) return parsed.data
  const issues = issuesOf(parsed.error)
  const message = clip(`Visual check Beat could not be built:\n\n${issueText(issues)}`, 1900)
  return beat.parse({
    kind: 'beat',
    version: 1,
    title,
    archetype: 'synthesis',
    stages: [
      {
        id: 'beat-error',
        label: 'Content error',
        blocks: [{ kind: 'explain', title: 'Content error', steps: [{ say: message }] }],
      },
    ],
  })
}

export function buildVisualCheckBeat(content: VisualCheckContent, sectionIdValue?: string): Beat {
  const section =
    (sectionIdValue
      ? content.sections.find((candidate) => candidate.id === sectionIdValue)
      : content.sections[0]) ??
    content.sections[0] ?? {
      id: 'content',
      title: 'Invalid content',
      pages: [],
    }
  const index = content.sections.indexOf(section)
  return buildVisualCheckSectionBeat(
    section,
    index >= 0 ? { index, count: content.sections.length } : undefined,
  )
}

/** Where a visual-check section sits in the run, and the section that follows it. */
export function visualCheckSectionAfter(
  data: Subject,
  moduleId: string,
): { index: number; count: number; next?: { id: string; title: string } } | undefined {
  const sections = ensureWorkspace(data).modules.filter((module) => isVisualCheckModuleId(module.id))
  const index = sections.findIndex((module) => module.id === moduleId)
  if (index < 0) return undefined
  const following = sections[index + 1]
  const title =
    following?.kind === 'activity' && following.tool.kind === 'beat'
      ? following.tool.title.replace(/^Visual check(?: \d+\/\d+)? · /, '')
      : following?.title
  return {
    index,
    count: sections.length,
    ...(following ? { next: { id: following.id, title: title ?? following.id } } : {}),
  }
}

/**
 * The check reads as one long Beat: finishing a section puts it away and opens the next one
 * in place. Nothing here asks the teacher, so a review run never spends a model call.
 */
export function advanceVisualCheck(data: Subject, moduleId: string): Subject {
  const next = visualCheckSectionAfter(data, moduleId)?.next
  if (!next) return data
  return openModule(closeModule(data, moduleId), next.id)
}

export type VisualCheckNotePatch = {
  status?: VisualCheckStatus | null
  text?: string
  /** Tick or untick one checklist step by index. */
  step?: { index: number; done: boolean }
}

export function updateVisualCheckNote(
  data: Subject,
  pageId: string,
  patch: VisualCheckNotePatch,
  now: number,
): Subject {
  const review: VisualCheckReview = data.visualCheck ?? { version: '0', notes: {} }
  const previous: VisualCheckNote = review.notes[pageId] ?? { text: '', at: now }
  const text = patch.text !== undefined ? patch.text.slice(0, 4000) : previous.text
  const status =
    patch.status === null ? undefined : patch.status !== undefined ? patch.status : previous.status
  let checked = previous.checked ?? []
  if (patch.step && Number.isInteger(patch.step.index) && patch.step.index >= 0 && patch.step.index < 32) {
    const { index, done } = patch.step
    const rest = checked.filter((value) => value !== index)
    checked = (done ? [...rest, index] : rest).sort((a, b) => a - b)
  }
  const notes = { ...review.notes }
  if (!status && !text && checked.length === 0) delete notes[pageId]
  else {
    const note: VisualCheckNote = {
      ...(status ? { status } : {}),
      text,
      at: now,
      ...(checked.length ? { checked } : {}),
    }
    notes[pageId] = note
  }
  return { ...data, visualCheck: { ...review, notes } }
}

export type VisualCheckTally = {
  total: number
  reviewed: number
  byStatus: Record<VisualCheckStatus, number>
}

const emptyTally = (): VisualCheckTally => ({
  total: 0,
  reviewed: 0,
  byStatus: { 'looks-right': 0, 'needs-work': 0, broken: 0, 'cant-test': 0 },
})

function tallyPages(pages: VisualCheckPage[], review: VisualCheckReview | undefined): VisualCheckTally {
  const tally = emptyTally()
  for (const page of pages) {
    tally.total += 1
    const status = review?.notes[page.id]?.status
    if (status) {
      tally.reviewed += 1
      tally.byStatus[status] += 1
    }
  }
  return tally
}

/** How far the reviewer is, overall and per section. A page counts as reviewed once it has a status. */
export function visualCheckProgress(
  content: VisualCheckContent,
  review: VisualCheckReview | undefined,
): {
  overall: VisualCheckTally
  sections: { id: string; title: string; tally: VisualCheckTally; firstOpenPageId?: string }[]
} {
  const sections = content.sections.map((section) => {
    const firstOpen = section.pages.find((page) => !review?.notes[page.id]?.status)
    return {
      id: section.id,
      title: section.title,
      tally: tallyPages(section.pages, review),
      ...(firstOpen ? { firstOpenPageId: firstOpen.id } : {}),
    }
  })
  return { overall: tallyPages(visualCheckPages(content), review), sections }
}

/** Put the current section away and open another, the same way finishing a section does. */
export function jumpToVisualCheckSection(data: Subject, fromModuleId: string, sectionIdValue: string): Subject {
  const target = visualCheckModuleId(sectionIdValue)
  if (target === fromModuleId) return data
  const exists = ensureWorkspace(data).modules.some((module) => module.id === target)
  if (!exists) return data
  return openModule(closeModule(data, fromModuleId), target)
}

export function completeVisualCheck(data: Subject, now: number): Subject {
  const review: VisualCheckReview = data.visualCheck ?? { version: '0', notes: {} }
  return { ...data, visualCheck: { ...review, doneAt: now } }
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

export function reconcileVisualCheckSubject(
  data: Subject,
  content: VisualCheckContent,
  now: number,
): Subject {
  let next = data
  let changed = false
  const freshRun = !!data.visualCheck && data.visualCheck.version !== content.version
  if (!data.visualCheck) {
    next = { ...next, visualCheck: { version: content.version, notes: {} } }
    changed = true
  } else if (data.visualCheck.version !== content.version) {
    const { doneAt: _doneAt, ...rest } = data.visualCheck
    next = { ...next, visualCheck: { ...rest, version: content.version, notes: data.visualCheck.notes } }
    changed = true
  }

  const ws = ensureWorkspace(next)
  const existingVisual = ws.modules.filter((module) => isVisualCheckModuleId(module.id))
  const desired: WorkspaceModule[] = content.sections.map((section, index) => {
    const moduleId = visualCheckModuleId(section.id)
    const built = buildVisualCheckSectionBeat(section, { index, count: content.sections.length })
    const existing = existingVisual.find((module) => module.id === moduleId)
    if (existing && existing.kind === 'activity' && existing.tool.kind === 'beat') {
      const sameTool =
        JSON.stringify(existing.tool) === JSON.stringify(built) && existing.title === built.title
      if (sameTool) return existing
      const { minimized: _minimized, ...rest } = existing
      return {
        ...rest,
        title: built.title,
        tool: built,
        work: { ...blankWork, beat: { stage: 0 } },
      }
    }
    const created = createActivityModule(moduleId, built, now, [], 'local')
    // First section open on the desk; the others are present and openable without tucking it.
    return index === 0 ? created : { ...created, open: false }
  })
  const sameVisual =
    existingVisual.length === desired.length &&
    existingVisual.every((module, index) => module === desired[index])
  if (!sameVisual) {
    const firstVisualIndex = ws.modules.findIndex((module) => isVisualCheckModuleId(module.id))
    const others = ws.modules.filter((module) => !isVisualCheckModuleId(module.id))
    const insertAt =
      firstVisualIndex >= 0
        ? ws.modules
            .slice(0, firstVisualIndex)
            .filter((module) => !isVisualCheckModuleId(module.id)).length
        : others.length
    const modules = [...others.slice(0, insertAt), ...desired, ...others.slice(insertAt)]
    next = withWorkspace(next, (workspace) => ({ ...workspace, modules }))
    changed = true
  }
  if ((freshRun || !data.visualCheck) && content.seedBank?.length) {
    const bank = next.bank ?? []
    const taken = new Set(bank.map((entry) => entry.id))
    const missing = content.seedBank
      .filter((seed) => !taken.has(seed.id) && (taken.add(seed.id), true))
      .slice(0, Math.max(0, maxBankEntries - bank.length))
    if (missing.length) {
      next = { ...next, bank: [...bank, ...missing] }
      changed = true
    }
  }
  if (freshRun) {
    // New content starts a clean pass: only the first section on the desk, anything else that
    // landed here (a teacher Beat, an earlier section) put away but kept in history.
    const firstId = desired[0]?.id
    next = withWorkspace(next, (workspace) => ({
      ...workspace,
      modules: workspace.modules.map((module) => {
        const { minimized: _minimized, ...rest } = module
        return { ...rest, open: module.id === firstId }
      }),
      focused: firstId,
    }))
    changed = true
  }
  return changed ? next : data
}

export function buildVisualCheckSubject(content: VisualCheckContent, now: number): Subject {
  return reconcileVisualCheckSubject(
    newSubject(VISUAL_CHECK_SUBJECT_ID, VISUAL_CHECK_SUBJECT_NAME),
    content,
    now,
  )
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
  if (
    folderBacked ||
    isFolderBackedSubject(current.data) ||
    current.data.id !== VISUAL_CHECK_SUBJECT_ID ||
    current.data.name !== VISUAL_CHECK_SUBJECT_NAME
  ) {
    console.warn(
      `Visual check subject id "${VISUAL_CHECK_SUBJECT_ID}" is occupied by something unexpected; leaving it untouched.`,
    )
    return { data: current.data, revision: current.revision, created: false, updated: false }
  }
  const next = reconcileVisualCheckSubject(current.data, content, now)
  if (next === current.data) {
    return { data: current.data, revision: current.revision, created: false, updated: false }
  }
  const revision = await port.save(next, current.revision)
  return { data: next, revision, created: false, updated: true }
}
