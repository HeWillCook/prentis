import { expect, test } from 'vitest'
import { newSubject, parseSlash, commands, commandsFor, ensureWorkspace } from '../src/app'
import { subject as subjectSchema, type StudioPort, type Subject } from '../src/contracts'
import {
  VISUAL_CHECK_MODULE_ID,
  VISUAL_CHECK_SUBJECT_ID,
  VISUAL_CHECK_SUBJECT_NAME,
  buildVisualCheckBeat,
  buildVisualCheckSubject,
  completeVisualCheck,
  ensureVisualCheckSubject,
  parseVisualCheckContent,
  reconcileVisualCheckSubject,
  updateVisualCheckNote,
} from '../src/ui/visualCheckLogic'

const content = (version = '1') => ({
  version,
  title: 'Prentis visual check',
  pages: [
    {
      id: 'formula-page',
      title: 'Formula',
      check: 'Look at **the formula**.',
      blocks: [
        {
          kind: 'formula',
          id: 'f1',
          title: 'Decay',
          latex: 'y = y_0 e^{-kt}',
          parts: [{ symbol: 'k', label: 'Rate', role: 'How fast it decays.' }],
        },
      ],
    },
    {
      id: 'table-page',
      title: 'Table',
      check: 'Look at the table.',
      blocks: [
        {
          kind: 'table',
          id: 't1',
          title: 'Models',
          columns: ['Name', 'Formula'],
          rows: [{ cells: ['Decay', '$e^{-kt}$'] }],
        },
      ],
    },
    {
      id: 'review-page',
      title: 'Review',
      check: 'Open review.',
      open: { command: 'review' },
    },
  ],
})

test('content validation turns a bad page into an error page that lists its zod issues', () => {
  const parsed = parseVisualCheckContent({
    version: '3',
    title: 'Broken check',
    pages: [
      { id: 'good', title: 'Good', check: 'Fine.', blocks: [{ kind: 'note', text: 'hi' }] },
      {
        id: 'bad-page',
        title: 'Bad',
        check: 'Look.',
        blocks: [{ kind: 'formula', id: 'f', latex: '' }],
      },
      {
        id: 'bad-command',
        title: 'Bad command',
        check: 'Open.',
        open: { command: 'not-a-command' },
      },
    ],
  })
  expect(parsed.version).toBe('3')
  const bad = parsed.pages[1]!
  expect(bad.kind).toBe('error')
  if (bad.kind === 'error') {
    expect(bad.displayId).toBe('bad-page')
    expect(bad.issues.length).toBeGreaterThan(0)
    expect(bad.check).toContain('bad-page')
    expect(bad.check).toContain('blocks.0.latex')
  }
  const badCommand = parsed.pages[2]!
  expect(badCommand.kind).toBe('error')
  if (badCommand.kind === 'error') expect(badCommand.issues.some((i) => i.message.includes('Unknown command'))).toBe(true)

  const beat = buildVisualCheckBeat(parsed)
  expect(beat.stages.map((stage) => stage.id)).toEqual(['good', 'bad-page', 'bad-command'])
  const firstBadBlock = beat.stages[1]!.blocks[0]!
  expect(firstBadBlock.kind).toBe('note')
  expect(firstBadBlock.kind === 'note' ? firstBadBlock.text : '').toContain('blocks.0.latex')
})

test('a check-only page still builds a valid Beat', () => {
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Only checks',
    pages: [{ id: 'one', title: 'One', check: 'Only a check.' }],
  })
  expect(parsed.pages[0]!.kind).toBe('ok')
  const beat = buildVisualCheckBeat(parsed)
  expect(beat.stages).toHaveLength(1)
  expect(beat.stages[0]!.blocks.some((block) => block.kind !== 'note')).toBe(true)
})

test('version change replaces the Beat content and preserves notes keyed by page id', () => {
  const first = buildVisualCheckSubject(parseVisualCheckContent(content('1')), 1000)
  let saved = updateVisualCheckNote(first, 'formula-page', { status: 'needs-work', text: 'Spacing is tight' }, 2000)
  saved = updateVisualCheckNote(saved, 'table-page', { status: 'looks-right', text: '' }, 2100)
  saved = completeVisualCheck(saved, 2200)

  expect(saved.visualCheck).toEqual({
    version: '1',
    notes: {
      'formula-page': { status: 'needs-work', text: 'Spacing is tight', at: 2000 },
      'table-page': { status: 'looks-right', text: '', at: 2100 },
    },
    doneAt: 2200,
  })
  expect(ensureWorkspace(saved).modules.filter((m) => m.id === VISUAL_CHECK_MODULE_ID)).toHaveLength(1)

  const nextContent = parseVisualCheckContent({
    ...content('2'),
    pages: [content('2').pages[0]!, { id: 'new-page', title: 'New', check: 'New check.' }],
  })
  const next = reconcileVisualCheckSubject(saved, nextContent, 3000)
  expect(next).not.toBe(saved)
  expect(next.visualCheck?.version).toBe('2')
  expect(next.visualCheck?.notes['formula-page']).toEqual(saved.visualCheck!.notes['formula-page'])
  expect(next.visualCheck?.notes['table-page']).toEqual(saved.visualCheck!.notes['table-page'])
  expect(next.visualCheck?.doneAt).toBeUndefined()
  const mod = ensureWorkspace(next).modules.find((m) => m.id === VISUAL_CHECK_MODULE_ID)!
  expect(mod.kind === 'activity' && mod.tool.kind === 'beat').toBe(true)
  if (mod.kind === 'activity' && mod.tool.kind === 'beat') {
    expect(mod.tool.stages.map((stage) => stage.id)).toEqual(['formula-page', 'new-page'])
  }
  expect(reconcileVisualCheckSubject(next, nextContent, 4000)).toBe(next)
})

test('review notes survive the normal subject contract and are optional on old subjects', () => {
  const old = subjectSchema.parse(newSubject('old', 'Old subject'))
  expect(old.visualCheck).toBeUndefined()
  const next = updateVisualCheckNote(
    buildVisualCheckSubject(parseVisualCheckContent(content()), 1000),
    'formula-page',
    { status: 'broken', text: 'The exponent is clipped' },
    1234,
  )
  const parsed = subjectSchema.parse(next)
  expect(parsed.visualCheck?.notes['formula-page']).toEqual({
    status: 'broken',
    text: 'The exponent is clipped',
    at: 1234,
  })
})

test('the dev subject is created once, leaves other subjects alone, and refreshes on demand', async () => {
  const rows = new Map<string, { data: Subject; revision: number }>()
  const other = newSubject('real-subject', 'Real subject')
  rows.set(other.id, { data: other, revision: 1 })
  const saves: { id: string; revision: number }[] = []
  const port: StudioPort = {
    list: async () => [...rows.values()].map((row) => ({ id: row.data.id, name: row.data.name })),
    load: async (id) => {
      const row = rows.get(id)
      if (!row) throw Error('missing')
      return { data: subjectSchema.parse(row.data), revision: row.revision }
    },
    save: async (data, revision) => {
      const parsed = subjectSchema.parse(data)
      saves.push({ id: parsed.id, revision })
      rows.set(parsed.id, { data: parsed, revision: revision + 1 })
      return revision + 1
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready',
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
  const parsed = parseVisualCheckContent(content('1'))
  const created = await ensureVisualCheckSubject(port, parsed, 1000)
  expect(created.created).toBe(true)
  expect(created.data.id).toBe(VISUAL_CHECK_SUBJECT_ID)
  expect(created.data.name).toBe(VISUAL_CHECK_SUBJECT_NAME)
  expect(rows.size).toBe(2)
  expect(rows.get('real-subject')?.data).toEqual(other)
  expect(ensureWorkspace(created.data).modules.filter((m) => m.id === VISUAL_CHECK_MODULE_ID)).toHaveLength(1)

  const again = await ensureVisualCheckSubject(port, parsed, 1500)
  expect(again.created).toBe(false)
  expect(again.updated).toBe(false)
  expect(saves).toHaveLength(1)
  expect([...rows.values()].filter((row) => row.data.name === VISUAL_CHECK_SUBJECT_NAME)).toHaveLength(1)

  rows.set(created.data.id, {
    data: updateVisualCheckNote(created.data, 'formula-page', { text: 'Keep me' }, 1600),
    revision: 2,
  })
  const changed = await ensureVisualCheckSubject(port, parseVisualCheckContent(content('2')), 2000)
  expect(changed.updated).toBe(true)
  expect(changed.data.visualCheck?.version).toBe('2')
  expect(changed.data.visualCheck?.notes['formula-page']?.text).toBe('Keep me')
  expect(rows.get('real-subject')?.data).toEqual(other)
})

test('/visual-check is a dev command in the shared registry', () => {
  const command = commands.find((c) => c.id === 'visual-check')
  expect(command).toMatchObject({ slash: 'visual-check', uses: 'local' })
  const slash = parseSlash('/visual-check')
  expect(slash.kind).toBe('command')
  if (slash.kind === 'command') expect(slash.command.id).toBe('visual-check')
  expect(commandsFor(newSubject('s', 'Subject')).map((c) => c.id)).toContain('visual-check')
})
