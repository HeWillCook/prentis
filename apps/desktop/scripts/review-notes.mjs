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
    `WHERE id = '${SUBJECT_ID}' OR name = '${SUBJECT_NAME}' ` +
    `ORDER BY CASE WHEN id = '${SUBJECT_ID}' THEN 0 ELSE 1 END LIMIT 1`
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

export function readPages(contentPath) {
  try {
    const parsed = JSON.parse(readFileSync(contentPath, 'utf8'))
    if (Array.isArray(parsed.pages)) {
      return parsed.pages
        .filter((page) => page && typeof page === 'object' && typeof page.id === 'string')
        .map((page) => ({ id: page.id, title: typeof page.title === 'string' ? page.title : page.id }))
    }
  } catch {
    // Fall back to the ids kept in the notes below.
  }
  return []
}

export function formatNotes(subject, pages) {
  const seen = new Set()
  const lines = [
    `${SUBJECT_NAME} notes`,
    `Subject: ${subject.name} (${subject.id})`,
    `Review version: ${subject.version ?? '—'}`,
    `Done: ${subject.doneAt ?? '—'}`,
    '',
  ]
  const print = (page) => {
    seen.add(page.id)
    const note = subject.notes[page.id]
    lines.push(`Page: ${page.id}`)
    lines.push(`Title: ${page.title}`)
    lines.push(`Status: ${note?.status ?? '—'}`)
    lines.push(`Updated: ${note?.at ?? '—'}`)
    lines.push(`Note: ${note?.text ?? ''}`)
    lines.push('')
  }
  for (const page of pages) print(page)
  for (const id of Object.keys(subject.notes)) {
    if (!seen.has(id)) print({ id, title: '(not in content file)' })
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
  const pages = readPages(contentPath)
  const known = new Set(pages.map((page) => page.id))
  for (const id of Object.keys(subject.notes)) {
    if (!known.has(id)) pages.push({ id, title: '(not in content file)' })
  }
  process.stdout.write(formatNotes(subject, pages))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
