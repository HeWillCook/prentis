import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { formatNotes, resolveStudyFile } from '../scripts/review-notes.mjs'

const desktop = process.cwd()
const script = join(desktop, 'scripts/review-notes.mjs')
const tempDirs = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const check = (id, rev, title) => ({
  id,
  rev,
  area: 'Area',
  tag: 'new',
  title,
  why: 'w',
  when: 'w',
  steps: ['s'],
  expect: ['e'],
})

function fixture(notes, doneAt) {
  const dir = mkdtempSync(join(tmpdir(), 'prentis-review-notes-'))
  tempDirs.push(dir)
  const db = join(dir, 'study.sqlite3')
  const contentFile = join(dir, 'content.json')
  writeFileSync(
    contentFile,
    JSON.stringify({
      version: 'bench-1',
      title: 'Visual check',
      intro: 'Test.',
      checks: [
        check('alpha', 1, 'Alpha works'),
        check('beta', 1, 'Beta overflows'),
        check('gamma', 1, 'Gamma untested'),
        check('delta', 2, 'Delta changed'),
      ],
    }),
  )
  const body = JSON.stringify({
    version: 1,
    id: 'prentis-visual-check',
    name: 'Prentis visual check',
    visualCheck: { version: 'bench-1', notes, ...(doneAt ? { doneAt } : {}) },
  })
  const sql = [
    'CREATE TABLE study_subjects(id TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL);',
    "INSERT INTO study_subjects VALUES('other','Real subject',1,'{}');",
    `INSERT INTO study_subjects VALUES('prentis-visual-check','Prentis visual check',3,'${body.replace(/'/g, "''")}');`,
  ].join('\n')
  execFileSync('sqlite3', [db], { input: sql })
  return { db, contentFile }
}

test('review-notes lists flagged checks first, then retests, unrated and working ones, from a read-only db', () => {
  const { db, contentFile } = fixture(
    {
      alpha: { status: 'looks-right', text: 'Calm and readable', at: 1700000000000, rev: 1 },
      beta: { status: 'broken', text: 'Column overflows the tile', at: 1700000000500, rev: 1 },
      delta: { status: 'needs-work', text: 'too small', at: 1700000000600, rev: 1 },
      'inline-old-page': { status: 'cant-test', text: 'from the old run', at: 1, checked: [0] },
    },
    1700000009999,
  )
  const result = spawnSync(process.execPath, [script, '--db', db, '--content', contentFile], {
    cwd: resolve(desktop, '../..'),
    encoding: 'utf8',
  })
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  const out = result.stdout
  expect(out).toContain('Version: bench-1')
  expect(out).toContain('Done: 1700000009999')
  expect(out).toContain('Summary: 4 checks · 2 left to test · works 1 · needs work 0 · broken 1 · can’t test 0')
  const order = ['## Flagged for Claude', '## Retest: changed since rated', '## Not rated yet', '## Works', '## Notes on checks no longer']
  const positions = order.map((heading) => out.indexOf(heading))
  expect(positions.every((at) => at >= 0)).toBe(true)
  expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  expect(out).toContain('[Broken] beta · rev 1 (rated on 1) · Area')
  expect(out).toContain('Note: Column overflows the tile')
  expect(out).toContain('[Needs work] delta · rev 2 (rated on 1)')
  expect(out).toContain('[—] gamma · rev 1')
  expect(out).toContain('Note: Calm and readable')
  expect(out).toContain('inline-old-page')
  expect(out).not.toContain('Real subject')
})

test('formatNotes leaves out empty groups', () => {
  const out = formatNotes(
    { id: 'prentis-visual-check', name: 'Prentis visual check', version: 'v', notes: {} },
    [{ id: 'a', rev: 1, title: 'A', area: 'Area' }],
  )
  expect(out).toContain('## Not rated yet (1)')
  expect(out).not.toContain('## Flagged')
  expect(out).not.toContain('## Works')
})

test('the study file prefers the current app folder and falls back to a legacy one', () => {
  const base = '/base'
  expect(resolveStudyFile(base, () => true)).toBe('/base/local.prentis.desktop/study.sqlite3')
  expect(resolveStudyFile(base, (path) => path.includes('local.manywise.desktop'))).toBe(
    '/base/local.manywise.desktop/study.sqlite3',
  )
})
