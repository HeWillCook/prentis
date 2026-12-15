import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, test } from 'vitest'

const desktop = process.cwd()
const script = join(desktop, 'scripts/review-notes.mjs')
const tempDirs = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('review-notes prints each page note and the Done timestamp from a read-only sqlite fixture', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prentis-review-notes-'))
  tempDirs.push(dir)
  const db = join(dir, 'study.sqlite3')
  const contentFile = join(dir, 'content.json')
  writeFileSync(
    contentFile,
    JSON.stringify({
      version: '2',
      title: 'Fixture check',
      pages: [
        { id: 'alpha', title: 'Alpha page', check: 'Check alpha.' },
        { id: 'beta', title: 'Beta page', check: 'Check beta.' },
        { id: 'gamma', title: 'Gamma page', check: 'Check gamma.' },
      ],
    }),
  )
  const body = JSON.stringify({
    version: 1,
    id: 'prentis-visual-check',
    name: 'Prentis visual check',
    visualCheck: {
      version: '2',
      notes: {
        alpha: { status: 'looks-right', text: 'Alpha feels calm and readable', at: 1700000000000 },
        beta: { status: 'broken', text: 'Column overflows the tile', at: 1700000000500 },
      },
      doneAt: 1700000009999,
    },
  })
  const sql = [
    'CREATE TABLE study_subjects(id TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL);',
    "INSERT INTO study_subjects VALUES('other','Real subject',1,'{}');",
    `INSERT INTO study_subjects VALUES('prentis-visual-check','Prentis visual check',3,'${body.replace(/'/g, "''")}');`,
  ].join('\n')
  execFileSync('sqlite3', [db], { input: sql })

  const result = spawnSync(process.execPath, [script, '--db', db, '--content', contentFile], {
    cwd: resolve(desktop, '../..'),
    encoding: 'utf8',
  })
  expect(result.status).toBe(0)
  const out = result.stdout
  expect(out).toContain('alpha')
  expect(out).toContain('Alpha page')
  expect(out).toContain('looks-right')
  expect(out).toContain('Alpha feels calm and readable')
  expect(out).toContain('1700000000000')
  expect(out).toContain('beta')
  expect(out).toContain('Beta page')
  expect(out).toContain('broken')
  expect(out).toContain('Column overflows the tile')
  expect(out).toContain('1700000000500')
  expect(out).toContain('gamma')
  expect(out).toContain('Gamma page')
  expect(out).toContain('1700000009999')
  expect(out).not.toContain('Real subject')
})

test('review-notes flattens sections, prints section titles as headers, and keeps orphaned notes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prentis-review-notes-'))
  tempDirs.push(dir)
  const db = join(dir, 'study.sqlite3')
  const contentFile = join(dir, 'content.json')
  writeFileSync(
    contentFile,
    JSON.stringify({
      version: '3',
      title: 'Fixture check',
      sections: [
        {
          id: 'one',
          title: 'Section One',
          pages: [{ id: 'alpha', title: 'Alpha page', check: 'Check alpha.' }],
        },
        {
          id: 'two',
          title: 'Section Two',
          pages: [
            { id: 'beta', title: 'Beta page', check: 'Check beta.' },
            { id: 'gamma', title: 'Gamma page', check: 'Check gamma.' },
          ],
        },
      ],
    }),
  )
  const body = JSON.stringify({
    version: 1,
    id: 'prentis-visual-check',
    name: 'Prentis visual check',
    visualCheck: {
      version: '3',
      notes: {
        alpha: { status: 'looks-right', text: 'Alpha note', at: 1700000000000 },
        gamma: { status: 'broken', text: 'Gamma note', at: 1700000000500 },
        orphan: { status: 'needs-work', text: 'Orphan note', at: 1700000000600 },
      },
      doneAt: 1700000009999,
    },
  })
  const sql = [
    'CREATE TABLE study_subjects(id TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL);',
    `INSERT INTO study_subjects VALUES('prentis-visual-check','Prentis visual check',3,'${body.replace(/'/g, "''")}');`,
  ].join('\n')
  execFileSync('sqlite3', [db], { input: sql })

  const result = spawnSync(process.execPath, [script, '--db', db, '--content', contentFile], {
    cwd: resolve(desktop, '../..'),
    encoding: 'utf8',
  })
  expect(result.status).toBe(0)
  const out = result.stdout
  expect(out).toContain('Section One')
  expect(out).toContain('Section Two')
  expect(out.indexOf('Section One')).toBeLessThan(out.indexOf('Section Two'))
  expect(out.indexOf('Section Two')).toBeLessThan(out.indexOf('Page: beta'))
  expect(out).toContain('Alpha note')
  expect(out).toContain('Gamma note')
  expect(out).toContain('Page: orphan')
  expect(out).toContain('Orphan note')
})

test('review-notes summarizes cant-test, area, and checklist progress including unchecked steps', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prentis-review-notes-'))
  tempDirs.push(dir)
  const db = join(dir, 'study.sqlite3')
  const contentFile = join(dir, 'content.json')
  writeFileSync(
    contentFile,
    JSON.stringify({
      version: '4',
      title: 'Trial 4 check',
      sections: [
        {
          id: 'bank',
          title: 'Bank',
          pages: [
            {
              id: 'undo-row',
              title: 'Inline undo',
              area: 'Bank',
              steps: ['Open Bank', 'Remove entry', 'Click Undo'],
              check: 'Check undo.',
            },
            {
              id: 'sitting-gate',
              title: 'Sitting gate',
              area: 'Exam sitting',
              steps: ['Start sitting', 'Check /f'],
              check: 'Check sitting.',
            },
            {
              id: 'untested-page',
              title: 'Untested',
              check: 'Check untested.',
            },
          ],
        },
      ],
    }),
  )
  const body = JSON.stringify({
    version: 1,
    id: 'prentis-visual-check',
    name: 'Prentis visual check',
    visualCheck: {
      version: '4',
      notes: {
        'undo-row': { status: 'broken', text: 'Undo disappeared', at: 1700000001000, checked: [0, 1] },
        'sitting-gate': { status: 'cant-test', text: 'No sitting UI yet', at: 1700000002000, checked: [] },
      },
    },
  })
  const sql = [
    'CREATE TABLE study_subjects(id TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL);',
    `INSERT INTO study_subjects VALUES('prentis-visual-check','Prentis visual check',1,'${body.replace(/'/g, "''")}');`,
  ].join('\n')
  execFileSync('sqlite3', [db], { input: sql })

  const result = spawnSync(process.execPath, [script, '--db', db, '--content', contentFile], {
    cwd: resolve(desktop, '../..'),
    encoding: 'utf8',
  })
  expect(result.status).toBe(0)
  const out = result.stdout
  expect(out).toContain('Summary: 2/3 reviewed (looks-right: 0, needs-work: 0, broken: 1, cant-test: 1)')
  expect(out).toContain('Area: Bank')
  expect(out).toContain('Checklist: 2/3')
  expect(out).toContain('Unchecked: 3. Click Undo')
  expect(out).toContain('Area: Exam sitting')
  expect(out).toContain('Status: cant-test')
  expect(out).toContain('Checklist: 0/2')
  expect(out).toContain('Unchecked: 1. Start sitting | 2. Check /f')
})
