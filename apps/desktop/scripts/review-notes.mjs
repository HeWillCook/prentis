#!/usr/bin/env node
// Read-only export of the developer visual check notes from the local study database.
// Mirrors study_file() in apps/desktop/src-tauri/src/lib.rs:
//   ~/Library/Application Support/local.prentis.desktop/study.sqlite3 when it exists,
//   otherwise the first legacy database that exists (local.manywise.desktop, local.learn.desktop).
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SUBJECT_ID = 'prentis-visual-check'
const SUBJECT_NAME = 'Prentis visual check'

export function resolveStudyFile(base = join(homedir(), 'Library', 'Application Support'), exists = existsSync) {
  const current = join(base, 'local.prentis.desktop', 'study.sqlite3')
  if (!exists(current)) {
    for (const legacy of ['local.manywise.desktop', 'local.learn.desktop']) {
      const previous = join(base, legacy, 'study.sqlite3')
      if (exists(previous)) return previous
    }
  }
  return current
}

export function parseArgs(argv) {
  const args = { db: undefined, content: undefined }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === '--db') args.db = argv[++i]
    else if (flag === '--content') args.content = argv[++i]
  }
  return args
}

export function readVisualCheckSubject(dbPath) {
  if (!existsSync(dbPath)) throw new Error(`Study database not found: ${dbPath}`)
  const sql =
    `SELECT id, name, body FROM study_subjects ` +
    `WHERE id = '${SUBJECT_ID}' LIMIT 1`
  const result = spawnSync('sqlite3', ['-readonly', '-json', dbPath, sql], { encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error((result.stderr || 'sqlite3 could not read the study database').trim())
  }
  const rows = JSON.parse(result.stdout.trim() || '[]')
  const row = rows[0]
  if (!row) throw new Error(`No "${SUBJECT_NAME}" subject in ${dbPath}`)
  let body
  try {
    body = JSON.parse(row.body)
  } catch {
    throw new Error(`The subject body in ${dbPath} is not valid JSON.`)
  }
  if (body.folderSnapshot && !body.visualCheck) {
    throw new Error('The visual check subject is folder-backed, so its notes are not in study_subjects.body.')
  }
  const review = body.visualCheck
  return {
    id: String(row.id),
    name: String(row.name),
    version: review?.version,
    notes: review?.notes ?? {},
    doneAt: review?.doneAt,
  }
}

function pageList(rawPages) {
  if (!Array.isArray(rawPages)) return []
  return rawPages
    .filter((page) => page && typeof page === 'object' && typeof page.id === 'string')
    .map((page) => ({
      id: page.id,
      title: typeof page.title === 'string' ? page.title : page.id,
      ...(typeof page.area === 'string' && page.area.trim() ? { area: page.area.trim() } : {}),
      ...(Array.isArray(page.steps)
        ? { steps: page.steps.filter((step) => typeof step === 'string' && step.trim()) }
        : {}),
    }))
}

export function readContent(contentPath) {
  try {
    const parsed = JSON.parse(readFileSync(contentPath, 'utf8'))
    if (Array.isArray(parsed.sections)) {
      return parsed.sections
        .filter((section) => section && typeof section === 'object')
        .map((section) => ({
          title: typeof section.title === 'string' ? section.title : undefined,
          pages: pageList(section.pages),
        }))
    }
    if (Array.isArray(parsed.pages)) {
      return [{ title: undefined, pages: pageList(parsed.pages) }]
    }
  } catch {
    // Fall back to the ids kept in the notes below.
  }
  return []
}

export function readPages(contentPath) {
  return readContent(contentPath).flatMap((section) => section.pages)
}

export function formatNotes(subject, input) {
  const sections =
    Array.isArray(input) &&
    input.length > 0 &&
    input.every((item) => item && typeof item === 'object' && Array.isArray(item.pages))
      ? input
      : [{ title: undefined, pages: input ?? [] }]
  const seen = new Set()
  const counts = { 'looks-right': 0, 'needs-work': 0, broken: 0, 'cant-test': 0 }
  let reviewed = 0
  let total = 0
  const tallied = new Set()
  for (const section of sections) {
    for (const page of section.pages ?? []) {
      if (tallied.has(page.id)) continue
      tallied.add(page.id)
      total += 1
      const status = subject.notes[page.id]?.status
      if (status) {
        reviewed += 1
        if (Object.hasOwn(counts, status)) counts[status] += 1
      }
    }
  }
  const lines = [
    `${SUBJECT_NAME} notes`,
    `Subject: ${subject.name} (${subject.id})`,
    `Review version: ${subject.version ?? '—'}`,
    `Done: ${subject.doneAt ?? '—'}`,
    `Summary: ${reviewed}/${total} reviewed (looks-right: ${counts['looks-right']}, needs-work: ${counts['needs-work']}, broken: ${counts.broken}, cant-test: ${counts['cant-test']})`,
    '',
  ]
  const print = (page) => {
    seen.add(page.id)
    const note = subject.notes[page.id]
    lines.push(`Page: ${page.id}`)
    lines.push(`Title: ${page.title}`)
    if (page.area) lines.push(`Area: ${page.area}`)
    lines.push(`Status: ${note?.status ?? '—'}`)
    if (page.steps?.length) {
      const done = new Set(Array.isArray(note?.checked) ? note.checked : [])
      const doneCount = page.steps.filter((_, index) => done.has(index)).length
      lines.push(`Checklist: ${doneCount}/${page.steps.length}`)
      if (
        (doneCount > 0 && doneCount < page.steps.length) ||
        note?.status === 'needs-work' ||
        note?.status === 'broken' ||
        note?.status === 'cant-test'
      ) {
        const missed = page.steps
          .map((step, index) => (done.has(index) ? null : `${index + 1}. ${step}`))
          .filter(Boolean)
        if (missed.length) lines.push(`Unchecked: ${missed.join(' | ')}`)
      }
    }
    lines.push(`Updated: ${note?.at ?? '—'}`)
    lines.push(`Note: ${note?.text ?? ''}`)
    lines.push('')
  }
  for (const section of sections) {
    if (section.title) {
      lines.push(`## ${section.title}`)
      lines.push('')
    }
    for (const page of section.pages ?? []) print(page)
  }
  return lines.join('\n').trimEnd() + '\n'
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const dbPath = args.db ?? process.env.PRENTIS_STUDY_DB ?? resolveStudyFile()
  const contentPath = args.content
    ? resolve(args.content)
    : resolve(import.meta.dirname, '../review/visual-check.json')
  const subject = readVisualCheckSubject(dbPath)
  const sections = readContent(contentPath)
  const known = new Set(sections.flatMap((section) => section.pages.map((page) => page.id)))
  const orphans = Object.keys(subject.notes)
    .filter((id) => !known.has(id))
    .map((id) => ({ id, title: '(not in content file)' }))
  if (orphans.length) sections.push({ title: 'Not in content file', pages: orphans })
  process.stdout.write(formatNotes(subject, sections))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
