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

const STATUS_LABEL = {
  'looks-right': 'Works',
  'needs-work': 'Needs work',
  broken: 'Broken',
  'cant-test': 'Can’t test',
}

/** The checks in the content file, or [] when it is missing or unreadable. */
export function readChecks(contentPath) {
  try {
    const parsed = JSON.parse(readFileSync(contentPath, 'utf8'))
    if (!Array.isArray(parsed.checks)) return []
    return parsed.checks
      .filter((check) => check && typeof check === 'object' && typeof check.id === 'string')
      .map((check) => ({
        id: check.id,
        rev: Number.isInteger(check.rev) ? check.rev : 1,
        title: typeof check.title === 'string' ? check.title : check.id,
        area: typeof check.area === 'string' ? check.area : '',
      }))
  } catch {
    return []
  }
}

const when = (at) => (Number.isFinite(at) ? `${new Date(at).toISOString()} (${at})` : '—')

/**
 * Flagged checks first (what Claude must act on), then retests, then unrated, then the ones
 * that work. Notes on checks that left the content file are kept at the end.
 */
export function formatNotes(subject, checks) {
  const groups = { flagged: [], retest: [], todo: [], works: [] }
  const counts = { 'looks-right': 0, 'needs-work': 0, broken: 0, 'cant-test': 0 }
  for (const check of checks) {
    const note = subject.notes[check.id]
    if (!note?.status) groups.todo.push(check)
    else if ((note.rev ?? 0) < check.rev) groups.retest.push(check)
    else {
      if (Object.hasOwn(counts, note.status)) counts[note.status] += 1
      ;(note.status === 'looks-right' ? groups.works : groups.flagged).push(check)
    }
  }
  const known = new Set(checks.map((check) => check.id))
  const orphans = Object.keys(subject.notes).filter((id) => !known.has(id))
  const left = groups.todo.length + groups.retest.length
  const lines = [
    `${SUBJECT_NAME} notes`,
    `Subject: ${subject.name} (${subject.id})`,
    `Version: ${subject.version ?? '—'}`,
    `Done: ${subject.doneAt ?? '—'}`,
    `Summary: ${checks.length} checks · ${left} left to test · works ${counts['looks-right']} · needs work ${counts['needs-work']} · broken ${counts.broken} · can’t test ${counts['cant-test']}`,
    '',
  ]
  const entry = (check, showNote = true) => {
    const note = subject.notes[check.id]
    const status = note?.status ? STATUS_LABEL[note.status] ?? note.status : '—'
    lines.push(`[${status}] ${check.id} · rev ${check.rev}${note?.rev !== undefined ? ` (rated on ${note.rev})` : ''} · ${check.area}`)
    lines.push(`  ${check.title}`)
    if (showNote && note?.text) lines.push(`  Note: ${note.text}`)
    if (note?.at !== undefined) lines.push(`  Updated: ${when(note.at)}`)
    lines.push('')
  }
  const section = (title, list, showNote = true) => {
    if (!list.length) return
    lines.push(`## ${title} (${list.length})`, '')
    for (const check of list) entry(check, showNote)
  }
  section('Flagged for Claude', groups.flagged)
  section('Retest: changed since rated', groups.retest)
  section('Not rated yet', groups.todo)
  section('Works', groups.works)
  if (orphans.length) {
    lines.push(`## Notes on checks no longer in the content file (${orphans.length})`, '')
    for (const id of orphans) entry({ id, rev: 0, title: '(not in content file)', area: '' })
  }
  return lines.join('\n').trimEnd() + '\n'
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const dbPath = args.db ?? process.env.PRENTIS_STUDY_DB ?? resolveStudyFile()
  const contentPath = args.content
    ? resolve(args.content)
    : resolve(import.meta.dirname, '../review/visual-check.json')
  process.stdout.write(formatNotes(readVisualCheckSubject(dbPath), readChecks(contentPath)))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
