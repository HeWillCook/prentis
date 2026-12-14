import { expect, test } from 'vitest'
import {
  addModule,
  availableCommands,
  commands,
  commandsFor,
  createActivityModule,
  findMentions,
  minimizeModule,
  newSubject,
  openSaved,
  parseSlash,
  quickItems,
  saveModule,
  searchQuick,
  searchWithPage,
} from '../src/app'
import type { Command } from '../src/app'
import { activity, type Subject } from '../src/contracts'

const tool = (title: string) =>
  activity.parse({ kind: 'steps', title, steps: [{ ask: 'Try it.', why: 'Because.' }] })

function sample(): Subject {
  let data = newSubject('calc', 'Calculus')
  data = {
    ...data,
    sources: [
      { id: 'mid', name: 'Midterm 2 practice.pdf', disk: { path: 'Midterm 2 practice.pdf', size: 1, stamp: '1' } },
      { id: 'notes', name: 'Lecture notes week 3.pdf', disk: { path: 'Lecture notes week 3.pdf', size: 1, stamp: '1' } },
    ],
  }
  data = addModule(data, createActivityModule('chain', tool('Chain rule'), 1))
  data = addModule(data, createActivityModule('logistic', tool('Logistic growth'), 2))
  data = saveModule(data, 'logistic', 3).data
  data = minimizeModule(data, 'chain')
  return data
}

test('slash parsing never turns a typo into a message', () => {
  expect(parseSlash('/open midterm')).toMatchObject({ kind: 'command', command: { id: 'open' }, arg: 'midterm' })
  expect(parseSlash('/SAVE  My sheet ')).toMatchObject({ kind: 'command', command: { id: 'save' }, arg: 'My sheet' })
  expect(parseSlash('/hlep')).toEqual({ kind: 'unknown', name: 'hlep' })
  expect(parseSlash('//etc/hosts is a path')).toEqual({ kind: 'escaped', text: '/etc/hosts is a path' })
  expect(parseSlash('what does /open do?')).toEqual({ kind: 'none' })
  expect(parseSlash('/')).toEqual({ kind: 'partial', name: '' })
  expect(parseSlash('/op')).toEqual({ kind: 'partial', name: 'op' })
})

test('every command has a unique slash name and states whether it uses the teacher', () => {
  const names = commands.map((c) => c.slash)
  expect(new Set(names).size).toBe(names.length)
  for (const c of commands) expect(['local', 'teacher', 'compose']).toContain(c.uses)
  expect(commands.filter((c) => c.uses === 'teacher').map((c) => c.id).sort()).toEqual(['next', 'similar'])
})

test('a pack command appears for a legacy subject and its pack, and hides for another pack', () => {
  const ids = (data: Subject) => commandsFor(data).map((command) => command.id)
  // No packs is the legacy subject: every tool stays, including /sheet.
  expect(ids(newSubject('s1', 'Diff Eq'))).toContain('sheet')
  expect(ids({ ...newSubject('s2', 'Diff Eq'), packs: ['math-stats'] })).toContain('sheet')
  expect(ids({ ...newSubject('s3', 'Essay'), packs: ['writing'] })).not.toContain('sheet')
  // Every core command stays whatever the packs say.
  expect(ids({ ...newSubject('s3', 'Essay'), packs: [] })).toEqual(
    commands.filter((command) => !command.pack).map((command) => command.id),
  )
  // /sheet is the cheat-sheet builder: local, with an optional topic argument.
  expect(commands.find((command) => command.id === 'sheet')).toMatchObject({
    slash: 'sheet',
    uses: 'local',
    pack: 'math-stats',
    arg: 'topic',
  })
  expect(parseSlash('/sheet phase portraits')).toMatchObject({
    kind: 'command',
    command: { id: 'sheet' },
    arg: 'phase portraits',
  })
})

test('one gate hides every pack command, not only /sheet', () => {
  // Two synthetic pack commands, so the gate is proven to read each command's own pack
  // rather than one hard-coded id. The same helper feeds palette, composer and refusal.
  const synthetic: Command[] = [
    { id: 'sheet', slash: 'sheet', title: 'Build the exam sheet', uses: 'local', pack: 'math-stats' },
    { id: 'topic', slash: 'topic', title: 'Change topic with writing', uses: 'local', pack: 'writing' },
    { id: 'notebook', slash: 'notebook', title: 'Open the Notebook', uses: 'local' },
  ]
  const ids = (packs: Subject['packs']) =>
    availableCommands(synthetic, { ...newSubject('s', 'Subject'), ...(packs === undefined ? {} : { packs }) }).map(
      (command) => command.id,
    )
  expect(ids(undefined)).toEqual(['sheet', 'topic', 'notebook'])
  expect(ids(['math-stats'])).toEqual(['sheet', 'notebook'])
  expect(ids(['writing'])).toEqual(['topic', 'notebook'])
  expect(ids([])).toEqual(['notebook'])
})

test('quick open lists uploads, saved items and cards on the desk, without duplicates', () => {
  let data = sample()
  data = openSaved(data, data.saved![0]!.id, 5)!.data
  const items = quickItems(data)
  expect(items.filter((i) => i.kind === 'upload').map((i) => i.label)).toEqual([
    'Midterm 2 practice.pdf',
    'Lecture notes week 3.pdf',
  ])
  expect(items.filter((i) => i.label.startsWith('Logistic growth'))).toHaveLength(1)
  expect(items.find((i) => i.label.startsWith('Logistic growth'))?.kind).toBe('saved')
  // Minimized/closed unsaved cards stay out of quick open; they live in History.
  expect(items.find((i) => i.label === 'Chain rule')).toBeUndefined()
})

test('closed cards stay out of quick open; they live in History', () => {
  const data = sample()
  const closed = {
    ...data,
    workspace: { ...data.workspace!, modules: data.workspace!.modules.map((m) => (m.id === 'chain' ? { ...m, open: false } : m)) },
  }
  expect(quickItems(closed).some((i) => i.label === 'Chain rule')).toBe(false)
})

test('search tolerates loose typing and ranks name starts first', () => {
  const items = quickItems(sample())
  expect(searchQuick(items, 'mid')[0]!.label).toBe('Midterm 2 practice.pdf')
  expect(searchQuick(items, 'lgst')[0]!.label.startsWith('Logistic growth')).toBe(true)
  expect(searchQuick(items, 'week 3')[0]!.label).toBe('Lecture notes week 3.pdf')
  expect(searchQuick(items, 'zzz')).toEqual([])
  expect(searchQuick(items, '').length).toBe(items.length)
})

test('a trailing page number opens an upload at that page', () => {
  const items = quickItems(sample())
  expect(searchWithPage(items, 'midterm 42')).toMatchObject({ page: 42, results: [{ label: 'Midterm 2 practice.pdf' }] })
  expect(searchWithPage(items, 'midterm p.7')).toMatchObject({ page: 7, results: [{ label: 'Midterm 2 practice.pdf' }] })
  const week = searchWithPage(items, 'week 3')
  expect(week.page).toBeUndefined()
  expect(week.results[0]!.label).toBe('Lecture notes week 3.pdf')
})

test('mentions are found only where the visible @name is still in the message', () => {
  const items = quickItems(sample())
  const mid = items.find((i) => i.label === 'Midterm 2 practice.pdf')!
  const saved = items.find((i) => i.kind === 'saved')!
  expect(findMentions('Explain question 4 in @Midterm 2 practice.pdf please', [mid, saved])).toEqual([mid])
  expect(findMentions('Explain question 4 please', [mid, saved])).toEqual([])
})
