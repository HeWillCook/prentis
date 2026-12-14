import { z } from 'zod'
import {
  addModule,
  commands,
  createActivityModule,
  ensureWorkspace,
  newSubject,
  withWorkspace,
  type CommandId,
} from '../app'
import {
  beat,
  beatBlock,
  blankWork,
  id,
  type Beat,
  type BeatBlock,
  type BeatStage,
  type StudioPort,
  type Subject,
  type VisualCheckNote,
  type VisualCheckReview,
  type VisualCheckStatus,
} from '../contracts'

// Developer-only visual check harness. This module is reached exclusively through guarded
// dynamic imports in dev; production builds must contain none of these strings or the content.

export const VISUAL_CHECK_SUBJECT_NAME = 'Prentis visual check'
export const VISUAL_CHECK_SUBJECT_ID = 'prentis-visual-check'
export const VISUAL_CHECK_MODULE_ID = 'visual-check'
export const VISUAL_CHECK_COMMAND_ID = 'visual-check'

export type VisualCheckIssue = { path: string; message: string }
export type VisualCheckOpen = { command: CommandId; arg?: string }
export type VisualCheckOkPage = {
  kind: 'ok'
  id: string
  title: string
  check: string
  blocks?: BeatBlock[]
  open?: VisualCheckOpen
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
export type VisualCheckContent = { version: string; title: string; pages: VisualCheckPage[] }

const commandId = z.string().refine(
  (value): value is CommandId => commands.some((command) => command.id === value),
  { message: 'Unknown command id' },
)

const pageSchema = z.strictObject({
  id,
  title: z.string().trim().min(1).max(160),
  check: z.string().trim().min(1).max(1200),
  blocks: z.array(beatBlock).min(1).max(9).optional(),
  open: z
    .strictObject({
      command: commandId,
      arg: z.string().trim().min(1).max(300).optional(),
    })
    .optional(),
})

const envelopeSchema = z.strictObject({
  version: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(300),
  pages: z.array(z.unknown()).min(1).max(8),
})

const clip = (text: string, max: number) => (text.length <= max ? text : text.slice(0, max).trimEnd())

function issuesOf(error: z.ZodError): VisualCheckIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.length ? issue.path.map(String).join('.') : 'page',
    message: issue.message,
  }))
}

function issueText(issues: VisualCheckIssue[]) {
  return issues.map((issue) => `- \`${issue.path}\`: ${issue.message}`).join('\n')
}

function invalidContent(title: string, issues: VisualCheckIssue[]): VisualCheckContent {
  return {
    version: 'invalid',
    title,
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
  }
}

function rawField(raw: unknown, key: string): string | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const value = (raw as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : undefined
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
  let pageId = base
  let suffix = index + 1
  while (seen.has(pageId)) pageId = `${base}-${suffix++}`
  seen.add(pageId)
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

export function parseVisualCheckContent(raw: unknown): VisualCheckContent {
  if (typeof raw === 'string') return parseVisualCheckJson(raw)
  const envelope = envelopeSchema.safeParse(raw)
  if (!envelope.success) {
    return invalidContent('Invalid visual check', issuesOf(envelope.error))
  }
  const seen = new Set<string>()
  const pages: VisualCheckPage[] = []
  envelope.data.pages.forEach((rawPage, index) => {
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
    pages.push({
      kind: 'ok',
      id: page.id,
      title: page.title,
      check: page.check,
      ...(page.blocks ? { blocks: page.blocks } : {}),
      ...(page.open ? { open: page.open as VisualCheckOpen } : {}),
    })
  })
  return { version: envelope.data.version, title: envelope.data.title, pages }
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

export function buildVisualCheckBeat(content: VisualCheckContent): Beat {
  const stages: BeatStage[] = content.pages.map((page) => {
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
  if (!stages.some((stage) => stage.blocks.some((block) => block.kind !== 'note'))) {
    const first = stages[0]!
    const firstBlock = first.blocks[0]
    const say = firstBlock && firstBlock.kind === 'note' ? firstBlock.text : first.label
    stages[0] = {
      ...first,
      blocks: [{ kind: 'explain', title: 'Check', steps: [{ say }] }, ...first.blocks.slice(1)],
    }
  }
  const title = clip(content.title.trim() || VISUAL_CHECK_SUBJECT_NAME, 300)
  const draft = { kind: 'beat' as const, version: 1 as const, title, archetype: 'synthesis' as const, stages }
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

export function updateVisualCheckNote(
  data: Subject,
  pageId: string,
  patch: { status?: VisualCheckStatus | null; text?: string },
  now: number,
): Subject {
  const review: VisualCheckReview = data.visualCheck ?? { version: '0', notes: {} }
  const previous = review.notes[pageId] ?? { text: '', at: now }
  const text = patch.text !== undefined ? patch.text.slice(0, 4000) : previous.text
  const status =
    patch.status === null ? undefined : patch.status !== undefined ? patch.status : previous.status
  const notes = { ...review.notes }
  if (!status && !text) delete notes[pageId]
  else {
    const note: VisualCheckNote = {
      ...(status ? { status } : {}),
      text,
      at: now,
    }
    notes[pageId] = note
  }
  return { ...data, visualCheck: { ...review, notes } }
}

export function completeVisualCheck(data: Subject, now: number): Subject {
  const review: VisualCheckReview = data.visualCheck ?? { version: '0', notes: {} }
  return { ...data, visualCheck: { ...review, doneAt: now } }
}

export function reconcileVisualCheckSubject(
  data: Subject,
  content: VisualCheckContent,
  now: number,
): Subject {
  const beat = buildVisualCheckBeat(content)
  let next = data
  let changed = false
  if (!data.visualCheck) {
    next = { ...next, visualCheck: { version: content.version, notes: {} } }
    changed = true
  } else if (data.visualCheck.version !== content.version) {
    const { doneAt: _doneAt, ...rest } = data.visualCheck
    next = { ...next, visualCheck: { ...rest, version: content.version, notes: data.visualCheck.notes } }
    changed = true
  }

  const existing = ensureWorkspace(next).modules.find((m) => m.id === VISUAL_CHECK_MODULE_ID)
  if (!existing || existing.kind !== 'activity' || existing.tool.kind !== 'beat') {
    next = addModule(next, createActivityModule(VISUAL_CHECK_MODULE_ID, beat, now, [], 'local'))
    changed = true
  } else {
    const sameTool = JSON.stringify(existing.tool) === JSON.stringify(beat)
    const sameOpen = existing.open && !existing.minimized && existing.title === beat.title
    if (!sameTool || !sameOpen) {
      const { minimized: _minimized, ...rest } = existing
      const replacement = {
        ...rest,
        open: true,
        title: beat.title,
        tool: beat,
        work: sameTool ? existing.work : { ...blankWork, beat: { stage: 0 } },
      }
      next = withWorkspace(next, (workspace) => ({
        ...workspace,
        modules: workspace.modules.map((m) => (m.id === VISUAL_CHECK_MODULE_ID ? replacement : m)),
        focused: VISUAL_CHECK_MODULE_ID,
      }))
      changed = true
    }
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
  const match =
    rows.find((row) => row.id === VISUAL_CHECK_SUBJECT_ID) ??
    rows.find((row) => row.name === VISUAL_CHECK_SUBJECT_NAME)
  if (!match) {
    const data = buildVisualCheckSubject(content, now)
    const revision = await port.save(data, 0)
    return { data, revision, created: true, updated: false }
  }
  const current = await port.load(match.id)
  const next = reconcileVisualCheckSubject(current.data, content, now)
  if (next === current.data) {
    return { data: current.data, revision: current.revision, created: false, updated: false }
  }
  const revision = await port.save(next, current.revision)
  return { data: next, revision, created: false, updated: true }
}
