import { expect, test, vi } from 'vitest'
import { commands, ensureWorkspace, newSubject, createActivityModule } from '../src/app'
import { beat, subject as subjectSchema, type StudioPort, type Subject } from '../src/contracts'
import { exampleBank } from '../src/ui/exampleBank'
import { visualCheckLoad } from '../src/ui/visualCheckContent'
import {
  VISUAL_CHECK_MODULE_ID,
  VISUAL_CHECK_SUBJECT_ID,
  VISUAL_CHECK_SUBJECT_NAME,
  buildVisualCheckSubject,
  checkState,
  completeVisualCheck,
  ensureVisualCheckSubject,
  nextOpenCheck,
  parseVisualCheckContent,
  reconcileVisualCheckSubject,
  updateVisualCheckNote,
  visualCheckTally,
  type VisualCheckContent,
} from '../src/ui/visualCheckLogic'

function content(overrides: Partial<VisualCheckContent> = {}): VisualCheckContent {
  const load = parseVisualCheckContent({
    version: 'v1',
    title: 'Visual check',
    intro: 'Test run.',
    checks: ['a', 'b', 'c'].map((id) => ({
      id,
      rev: 1,
      area: 'Area',
      tag: 'new',
      title: `Check ${id}`,
      why: 'Why.',
      when: 'When.',
      steps: ['Do it'],
      expect: ['It works'],
    })),
    ...overrides,
  })
  if (!load.ok) throw new Error(load.issues.join('\n'))
  return load.content
}

test('the shipped content parses, names only real commands and keeps a fixed check’s answer with the note', () => {
  expect(visualCheckLoad.ok ? [] : visualCheckLoad.issues).toEqual([])
  if (!visualCheckLoad.ok) return
  const ids = new Set(commands.map((command) => command.id))
  for (const check of visualCheckLoad.content.checks) {
    if (check.open) expect(ids.has(check.open.command)).toBe(true)
    if (check.tag === 'fixed') expect(check.fix).toBeTruthy()
  }
})

test('the parser reports problems instead of throwing', () => {
  const bad = parseVisualCheckContent({ version: 'v', title: 't', intro: 'i', checks: [] })
  expect(bad.ok).toBe(false)
  const dup = parseVisualCheckContent({
    version: 'v',
    title: 't',
    intro: 'i',
    checks: [
      { id: 'a', rev: 1, area: 'A', tag: 'fixed', title: 'T', why: 'w', when: 'w', steps: ['s'], expect: ['e'] },
      { id: 'a', rev: 1, area: 'A', tag: 'new', title: 'T', why: 'w', when: 'w', steps: ['s'], expect: ['e'], open: { command: 'nope', label: 'x' } },
    ],
  })
  expect(dup.ok).toBe(false)
  if (dup.ok) return
  expect(dup.issues.join('\n')).toMatch(/duplicate id a/)
  expect(dup.issues.join('\n')).toMatch(/a fixed check says what changed/)
  expect(dup.issues.join('\n')).toMatch(/unknown command/)
})

test('a rating counts for the revision it was given on, and a revision bump asks for a retest', () => {
  const c = content()
  let data = buildVisualCheckSubject(c, 1)
  const a = c.checks[0]!
  expect(checkState(a, data.visualCheck?.notes.a)).toBe('todo')
  data = updateVisualCheckNote(data, a, { status: 'looks-right' }, 2)
  expect(data.visualCheck?.notes.a).toMatchObject({ status: 'looks-right', rev: 1 })
  expect(checkState(a, data.visualCheck?.notes.a)).toBe('rated')
  // A note on its own keeps the earlier stamp.
  data = updateVisualCheckNote(data, { ...a, rev: 2 }, { text: 'still fine' }, 3)
  expect(data.visualCheck?.notes.a).toMatchObject({ status: 'looks-right', rev: 1, text: 'still fine' })
  expect(checkState({ ...a, rev: 2 }, data.visualCheck?.notes.a)).toBe('retest')
  // Rating again on revision 2 clears the retest.
  data = updateVisualCheckNote(data, { ...a, rev: 2 }, { status: 'needs-work' }, 4)
  expect(checkState({ ...a, rev: 2 }, data.visualCheck?.notes.a)).toBe('rated')
  // Clearing the status and the note removes the entry entirely.
  data = updateVisualCheckNote(data, a, { status: null, text: '' }, 5)
  expect(data.visualCheck?.notes.a).toBeUndefined()
})

test('any change after Mark done reopens the run', () => {
  const c = content()
  let data = completeVisualCheck(buildVisualCheckSubject(c, 1), 10)
  expect(data.visualCheck?.doneAt).toBe(10)
  data = updateVisualCheckNote(data, c.checks[1]!, { status: 'broken' }, 11)
  expect(data.visualCheck?.doneAt).toBeUndefined()
})

test('the queue skips rated checks, wraps around and tallies flags', () => {
  const c = content()
  let data = buildVisualCheckSubject(c, 1)
  data = updateVisualCheckNote(data, c.checks[1]!, { status: 'looks-right' }, 2)
  expect(nextOpenCheck(c, data.visualCheck)?.id).toBe('a')
  expect(nextOpenCheck(c, data.visualCheck, 'a')?.id).toBe('c')
  expect(nextOpenCheck(c, data.visualCheck, 'c')?.id).toBe('a')
  data = updateVisualCheckNote(data, c.checks[0]!, { status: 'broken' }, 3)
  data = updateVisualCheckNote(data, c.checks[2]!, { status: 'cant-test' }, 4)
  expect(nextOpenCheck(c, data.visualCheck, 'a')).toBeUndefined()
  expect(visualCheckTally(c, data.visualCheck)).toMatchObject({
    total: 3,
    left: 0,
    byStatus: { 'looks-right': 1, broken: 1, 'cant-test': 1, 'needs-work': 0 },
  })
})

test('a new version wipes old notes, removes the old section cards and puts the check alone on the desk', () => {
  const c = content()
  const oldSection = createActivityModule(
    'visual-check-study-labs',
    beat.parse({
      kind: 'beat',
      version: 1,
      title: 'Old section',
      archetype: 'synthesis',
      stages: [{ id: 's', label: 'S', blocks: [{ kind: 'explain', title: 'x', steps: [{ say: 'x' }] }] }],
    }),
    1,
    [],
    'local',
  )
  const other = { ...oldSection, id: 'teacher-beat' }
  const before: Subject = {
    ...newSubject(VISUAL_CHECK_SUBJECT_ID, VISUAL_CHECK_SUBJECT_NAME),
    visualCheck: {
      version: 'trial6-a',
      notes: { 'inline-trial6-reader': { status: 'cant-test', text: 'old', at: 1, checked: [0] } },
    },
    workspace: { modules: [other, oldSection], focused: 'visual-check-study-labs' } as Subject['workspace'],
  }
  // Old saved notes, checklist ticks included, still parse.
  expect(subjectSchema.safeParse(before).success).toBe(true)
  const after = reconcileVisualCheckSubject(before, { ...c, seedExampleBank: true }, 5)
  expect(after.visualCheck).toEqual({ version: 'v1', notes: {} })
  const ws = ensureWorkspace(after)
  expect(ws.modules.map((m) => m.id)).toEqual(['teacher-beat', VISUAL_CHECK_MODULE_ID])
  expect(ws.modules.find((m) => m.id === 'teacher-beat')?.open).toBe(false)
  expect(ws.modules.find((m) => m.id === VISUAL_CHECK_MODULE_ID)?.open).toBe(true)
  expect(ws.focused).toBe(VISUAL_CHECK_MODULE_ID)
  expect(after.bank?.map((entry) => entry.id)).toEqual(exampleBank.map((entry) => entry.id))
  expect(subjectSchema.safeParse(after).success).toBe(true)
})

test('the same version keeps notes, and an unchanged subject is returned as is', () => {
  const c = content()
  let data = buildVisualCheckSubject(c, 1)
  data = updateVisualCheckNote(data, c.checks[0]!, { status: 'looks-right' }, 2)
  expect(reconcileVisualCheckSubject(data, c, 3)).toBe(data)
  const bumped = { ...c, checks: c.checks.map((check) => (check.id === 'a' ? { ...check, rev: 2 } : check)) }
  const next = reconcileVisualCheckSubject(data, bumped, 4)
  expect(next.visualCheck?.notes.a?.status).toBe('looks-right')
  expect(checkState(bumped.checks[0]!, next.visualCheck?.notes.a)).toBe('retest')
  // A new intro rebuilds the card but keeps notes.
  const reworded = reconcileVisualCheckSubject(data, { ...c, intro: 'New words.' }, 5)
  expect(reworded).not.toBe(data)
  expect(reworded.visualCheck?.notes.a?.status).toBe('looks-right')
})

test('ensure creates the subject once and leaves an occupied id alone', async () => {
  const c = content()
  const saved: Subject[] = []
  const store = new Map<string, Subject>()
  const port = {
    list: async () => [...store.values()].map((row) => ({ id: row.id, name: row.name })),
    load: async (id: string) => ({ data: store.get(id)!, revision: 1 }),
    save: async (data: Subject, revision: number) => {
      saved.push(data)
      store.set(data.id, data)
      return revision + 1
    },
  } as unknown as StudioPort
  const first = await ensureVisualCheckSubject(port, c, 1)
  expect(first.created).toBe(true)
  const second = await ensureVisualCheckSubject(port, c, 2)
  expect(second).toMatchObject({ created: false, updated: false })
  expect(saved).toHaveLength(1)

  store.set(VISUAL_CHECK_SUBJECT_ID, { ...newSubject(VISUAL_CHECK_SUBJECT_ID, 'My real notes') })
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const occupied = await ensureVisualCheckSubject(port, c, 3)
  expect(occupied.updated).toBe(false)
  expect(saved).toHaveLength(1)
  warn.mockRestore()
})
