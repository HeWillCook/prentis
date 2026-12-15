import { expect, test, vi } from 'vitest'
import {
  maxBankEntries,
  newSubject,
  parseSlash,
  commands,
  commandsFor,
  ensureWorkspace,
} from '../src/app'
import { subject as subjectSchema, type StudioPort, type Subject } from '../src/contracts'
import {
  VISUAL_CHECK_MODULE_ID,
  VISUAL_CHECK_SUBJECT_ID,
  VISUAL_CHECK_SUBJECT_NAME,
  advanceVisualCheck,
  buildVisualCheckBeat,
  buildVisualCheckSubject,
  completeVisualCheck,
  ensureVisualCheckSubject,
  isVisualCheckModuleId,
  parseVisualCheckContent,
  reconcileVisualCheckSubject,
  updateVisualCheckNote,
  visualCheckModuleId,
  visualCheckPages,
  visualCheckSectionAfter,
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

const section = (id: string, count: number, check = id) => ({
  id,
  title: `Section ${id}`,
  pages: Array.from({ length: count }, (_, index) => ({
    id: `${id}-p${index + 1}`,
    title: `${id} page ${index + 1}`,
    check: `Check ${check} page ${index + 1}.`,
  })),
})

const manyContent = (version = '1', override?: { id: string; check: string }) => ({
  version,
  title: 'Many pages',
  sections: ['alpha', 'beta', 'gamma', 'delta'].map((id) => {
    const built = section(id, 7)
    if (override?.id !== id) return built
    return {
      ...built,
      pages: built.pages.map((page, index) =>
        index === 0 ? { ...page, check: override.check } : page,
      ),
    }
  }),
})

function makePort(
  rows: Map<string, { data: Subject; revision: number }>,
  options: { folderStatus?: (id: string) => Promise<string | null> } = {},
) {
  const saves: { id: string; revision: number }[] = []
  const port: StudioPort = {
    ...(options.folderStatus
      ? {
          folder: {
            status: options.folderStatus,
          } as unknown as StudioPort['folder'],
        }
      : {}),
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
  return { port, saves }
}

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
  expect(parsed.sections).toHaveLength(1)
  expect(parsed.sections[0]!.id).toBe('main')
  const pages = visualCheckPages(parsed)
  const bad = pages[1]!
  expect(bad.kind).toBe('error')
  if (bad.kind === 'error') {
    expect(bad.displayId).toBe('bad-page')
    expect(bad.issues.length).toBeGreaterThan(0)
    expect(bad.check).toContain('bad-page')
    expect(bad.check).toContain('blocks.0.latex')
  }
  const badCommand = pages[2]!
  expect(badCommand.kind).toBe('error')
  if (badCommand.kind === 'error')
    expect(badCommand.issues.some((i) => i.message.includes('Unknown command'))).toBe(true)

  const beat = buildVisualCheckBeat(parsed)
  expect(beat.stages.map((stage) => stage.id)).toEqual(['good', 'bad-page', 'bad-command'])
  const firstBadBlock = beat.stages[1]!.blocks[0]!
  expect(firstBadBlock.kind).toBe('note')
  expect(firstBadBlock.kind === 'note' ? firstBadBlock.text : '').toContain('blocks.0.latex')
})

test('Open it rejects teacher and compose commands and keeps local commands', () => {
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Commands',
    pages: [
      { id: 'next-page', title: 'Next', check: 'Open next.', open: { command: 'next' } },
      { id: 'similar-page', title: 'Similar', check: 'Open similar.', open: { command: 'similar' } },
      { id: 'topic-page', title: 'Topic', check: 'Compose topic.', open: { command: 'topic' } },
      {
        id: 'visual-page',
        title: 'Visual',
        check: 'Open visual check.',
        open: { command: 'visual-check' },
      },
      { id: 'review-page', title: 'Review', check: 'Open review.', open: { command: 'review' } },
    ],
  })
  const pages = visualCheckPages(parsed)
  for (const page of pages.slice(0, 3)) {
    expect(page.kind).toBe('error')
    if (page.kind === 'error') {
      expect(page.issues.some((issue) => issue.message.includes('Unknown command'))).toBe(true)
    }
  }
  expect(pages[3]!.kind).toBe('ok')
  expect(pages[4]!.kind).toBe('ok')
  if (pages[4]!.kind === 'ok') expect(pages[4]!.open).toEqual({ command: 'review' })
})

test('error page ids keep the id schema length when a duplicate needs a suffix', () => {
  const long = 'a'.repeat(64)
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Long ids',
    pages: [
      { id: long, title: 'First', check: 'Look.' },
      { id: long, title: 'Second', check: 'Look again.' },
    ],
  })
  const pages = visualCheckPages(parsed)
  expect(pages[0]!.kind).toBe('ok')
  const error = pages[1]!
  expect(error.kind).toBe('error')
  expect(error.id).toBe('a'.repeat(62) + '-2')
  expect(error.id.length).toBeLessThanOrEqual(64)
  expect(error.id).toMatch(/^[a-zA-Z0-9_-]{1,64}$/)
})

test('a check-only page still builds a valid Beat', () => {
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Only checks',
    pages: [{ id: 'one', title: 'One', check: 'Only a check.' }],
  })
  expect(visualCheckPages(parsed)[0]!.kind).toBe('ok')
  const beat = buildVisualCheckBeat(parsed)
  expect(beat.stages).toHaveLength(1)
  expect(beat.stages[0]!.blocks.some((block) => block.kind !== 'note')).toBe(true)
})

test('version change replaces the Beat content and preserves notes keyed by page id', () => {
  const first = buildVisualCheckSubject(parseVisualCheckContent(content('1')), 1000)
  let saved = updateVisualCheckNote(
    first,
    'formula-page',
    { status: 'needs-work', text: 'Spacing is tight' },
    2000,
  )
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
  const mainId = visualCheckModuleId('main')
  expect(ensureWorkspace(saved).modules.filter((m) => m.id === mainId)).toHaveLength(1)
  expect(isVisualCheckModuleId(mainId)).toBe(true)
  expect(isVisualCheckModuleId(VISUAL_CHECK_MODULE_ID)).toBe(true)
  expect(isVisualCheckModuleId('visual-checker')).toBe(false)
  expect(isVisualCheckModuleId('activity')).toBe(false)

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
  const mod = ensureWorkspace(next).modules.find((m) => m.id === mainId)!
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
  const { port, saves } = makePort(rows)
  const parsed = parseVisualCheckContent(content('1'))
  const created = await ensureVisualCheckSubject(port, parsed, 1000)
  expect(created.created).toBe(true)
  expect(created.data.id).toBe(VISUAL_CHECK_SUBJECT_ID)
  expect(created.data.name).toBe(VISUAL_CHECK_SUBJECT_NAME)
  expect(rows.size).toBe(2)
  expect(rows.get('real-subject')?.data).toEqual(other)
  expect(
    ensureWorkspace(created.data).modules.filter((m) => m.id === visualCheckModuleId('main')),
  ).toHaveLength(1)

  const again = await ensureVisualCheckSubject(port, parsed, 1500)
  expect(again.created).toBe(false)
  expect(again.updated).toBe(false)
  expect(saves).toHaveLength(1)
  expect(reconcileVisualCheckSubject(created.data, parsed, 1600)).toBe(created.data)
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

test('a real subject named like the dev subject is never matched or modified by name', async () => {
  const rows = new Map<string, { data: Subject; revision: number }>()
  const real = newSubject('real-1', VISUAL_CHECK_SUBJECT_NAME)
  rows.set(real.id, { data: real, revision: 4 })
  const { port, saves } = makePort(rows)
  const contentFile = parseVisualCheckContent(content('1'))

  const result = await ensureVisualCheckSubject(port, contentFile, 1000)
  expect(result.created).toBe(true)
  expect(result.data.id).toBe(VISUAL_CHECK_SUBJECT_ID)
  expect(rows.get('real-1')).toEqual({ data: real, revision: 4 })
  expect(saves.map((save) => save.id)).toEqual([VISUAL_CHECK_SUBJECT_ID])
})

test('a folder-backed or unexpected row with the dev id is never written', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const contentFile = parseVisualCheckContent(content('1'))
    const base = buildVisualCheckSubject(contentFile, 500)

    const byDisk = new Map<string, { data: Subject; revision: number }>()
    const withDisk: Subject = {
      ...base,
      sources: [
        {
          id: 'source-1',
          name: 'notes.pdf',
          disk: { path: 'notes.pdf', size: 12, stamp: 'stamp' },
        },
      ],
    }
    byDisk.set(withDisk.id, { data: withDisk, revision: 3 })
    const diskPort = makePort(byDisk)
    const diskResult = await ensureVisualCheckSubject(diskPort.port, contentFile, 1000)
    expect(diskResult.updated).toBe(false)
    expect(diskPort.saves).toHaveLength(0)
    expect(byDisk.get(withDisk.id)).toEqual({ data: withDisk, revision: 3 })
    expect(warn).toHaveBeenCalled()

    const byFolder = new Map<string, { data: Subject; revision: number }>()
    byFolder.set(base.id, { data: base, revision: 2 })
    const folderPort = makePort(byFolder, {
      folderStatus: async (id) => (id === base.id ? '/Users/dev/Study' : null),
    })
    const folderResult = await ensureVisualCheckSubject(folderPort.port, contentFile, 1000)
    expect(folderResult.updated).toBe(false)
    expect(folderPort.saves).toHaveLength(0)
    expect(byFolder.get(base.id)).toEqual({ data: base, revision: 2 })
    expect(warn).toHaveBeenCalledTimes(2)
  } finally {
    warn.mockRestore()
  }
})

test('many pages split into section modules, first open, others present and openable', () => {
  const parsed = parseVisualCheckContent(manyContent())
  expect(parsed.sections).toHaveLength(4)
  expect(visualCheckPages(parsed)).toHaveLength(28)
  const subject = buildVisualCheckSubject(parsed, 1000)
  const ws = ensureWorkspace(subject)
  const modules = ws.modules.filter((m) => isVisualCheckModuleId(m.id))
  expect(modules.map((m) => m.id)).toEqual(
    ['alpha', 'beta', 'gamma', 'delta'].map((id) => visualCheckModuleId(id)),
  )
  for (const mod of modules) {
    expect(mod.id.length).toBeLessThanOrEqual(64)
    expect(mod.kind).toBe('activity')
    if (mod.kind === 'activity' && mod.tool.kind === 'beat') {
      expect(mod.tool.stages).toHaveLength(7)
      expect(mod.tool.title).toMatch(
        new RegExp(`^Visual check \\d/4 · Section ${mod.id.slice('visual-check-'.length)}$`),
      )
    }
  }
  expect(modules[0]!.open).toBe(true)
  expect(modules.slice(1).every((mod) => !mod.open)).toBe(true)
  expect(ws.focused).toBe(modules[0]!.id)
})

test('page ids are globally unique across sections', () => {
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Duplicate ids',
    sections: [
      { id: 'one', title: 'One', pages: [{ id: 'shared', title: 'First', check: 'Check.' }] },
      { id: 'two', title: 'Two', pages: [{ id: 'shared', title: 'Second', check: 'Check.' }] },
    ],
  })
  const pages = visualCheckPages(parsed)
  expect(pages[0]!.kind).toBe('ok')
  expect(pages[1]!.kind).toBe('error')
  if (pages[1]!.kind === 'error') {
    expect(pages[1]!.issues.some((issue) => issue.message.includes('Duplicate page id'))).toBe(true)
  }
})

test('changing one section resets only that section work', () => {
  const initial = parseVisualCheckContent(manyContent())
  let subject = buildVisualCheckSubject(initial, 1000)
  subject = updateVisualCheckNote(subject, 'alpha-p1', { text: 'Keep alpha note' }, 1100)
  const ws = ensureWorkspace(subject)
  subject = {
    ...subject,
    workspace: {
      ...ws,
      modules: ws.modules.map((mod) =>
        mod.id === visualCheckModuleId('alpha') && mod.kind === 'activity'
          ? { ...mod, work: { ...mod.work, beat: { stage: 2 } } }
          : mod.id === visualCheckModuleId('gamma') && mod.kind === 'activity'
            ? { ...mod, work: { ...mod.work, beat: { stage: 3 } } }
            : mod,
      ),
    },
  }
  subject = subjectSchema.parse(subject)

  const next = reconcileVisualCheckSubject(
    subject,
    parseVisualCheckContent(manyContent('1', { id: 'beta', check: 'Changed beta' })),
    2000,
  )
  const modules = ensureWorkspace(next).modules
  const byId = (id: string) => modules.find((mod) => mod.id === visualCheckModuleId(id))!
  const alpha = byId('alpha')
  const gamma = byId('gamma')
  expect(alpha.kind === 'activity' && alpha.work.beat?.stage).toBe(2)
  expect(gamma.kind === 'activity' && gamma.work.beat?.stage).toBe(3)
  const beta = byId('beta')
  expect(beta.kind).toBe('activity')
  if (beta.kind === 'activity' && beta.tool.kind === 'beat') {
    expect(beta.work.beat?.stage).toBe(0)
    expect(beta.tool.stages[0]!.blocks[0]).toMatchObject({ kind: 'explain' })
  }
  expect(next.visualCheck?.notes['alpha-p1']?.text).toBe('Keep alpha note')
})

test('removed sections and the legacy visual-check module are cleaned up in one pass', () => {
  const initial = parseVisualCheckContent({
    version: '1',
    title: 'Cleanup',
    sections: [section('alpha', 2), section('beta', 2), section('gamma', 2)],
  })
  let subject = buildVisualCheckSubject(initial, 1000)
  const ws = ensureWorkspace(subject)
  subject = subjectSchema.parse({
    ...subject,
    workspace: {
      ...ws,
      modules: [
        ...ws.modules,
        {
          ...ws.modules[0]!,
          id: VISUAL_CHECK_MODULE_ID,
          title: 'Legacy visual check',
        },
      ],
    },
  })
  const next = reconcileVisualCheckSubject(
    subject,
    parseVisualCheckContent({
      version: '1',
      title: 'Cleanup',
      sections: [section('alpha', 2), section('gamma', 2), section('epsilon', 2)],
    }),
    2000,
  )
  const modules = ensureWorkspace(next).modules
  expect(modules.some((mod) => mod.id === VISUAL_CHECK_MODULE_ID)).toBe(false)
  expect(modules.some((mod) => mod.id === visualCheckModuleId('beta'))).toBe(false)
  expect(modules.map((mod) => mod.id).filter(isVisualCheckModuleId)).toEqual(
    ['alpha', 'gamma', 'epsilon'].map((id) => visualCheckModuleId(id)),
  )
  const epsilon = modules.find((mod) => mod.id === visualCheckModuleId('epsilon'))!
  expect(epsilon.open).toBe(false)
  expect(modules.find((mod) => mod.id === visualCheckModuleId('alpha'))!.open).toBe(true)
})

test('notes survive page moves and version bumps', () => {
  const first = parseVisualCheckContent({
    version: '1',
    title: 'Moves',
    sections: [
      {
        id: 'one',
        title: 'One',
        pages: [
          { id: 'a', title: 'A', check: 'Check A.' },
          { id: 'b', title: 'B', check: 'Check B.' },
        ],
      },
      { id: 'two', title: 'Two', pages: [{ id: 'c', title: 'C', check: 'Check C.' }] },
    ],
  })
  let subject = buildVisualCheckSubject(first, 1000)
  subject = updateVisualCheckNote(subject, 'a', { status: 'needs-work', text: 'A note' }, 1100)
  subject = completeVisualCheck(subject, 1200)
  const moved = parseVisualCheckContent({
    version: '2',
    title: 'Moves',
    sections: [
      {
        id: 'two',
        title: 'Two v2',
        pages: [
          { id: 'c', title: 'C', check: 'Check C.' },
          { id: 'a', title: 'A', check: 'Check A.' },
        ],
      },
      { id: 'one', title: 'One', pages: [{ id: 'b', title: 'B', check: 'Check B.' }] },
    ],
  })
  const next = reconcileVisualCheckSubject(subject, moved, 3000)
  expect(next.visualCheck?.version).toBe('2')
  expect(next.visualCheck?.notes['a']).toEqual({
    status: 'needs-work',
    text: 'A note',
    at: 1100,
  })
  expect(next.visualCheck?.doneAt).toBeUndefined()
  const two = ensureWorkspace(next).modules.find(
    (mod) => mod.id === visualCheckModuleId('two'),
  )!
  expect(two.kind === 'activity' && two.tool.kind === 'beat').toBe(true)
  if (two.kind === 'activity' && two.tool.kind === 'beat') {
    expect(two.tool.stages.map((stage) => stage.id)).toEqual(['c', 'a'])
  }
  const edited = updateVisualCheckNote(next, 'a', { text: 'Updated after move' }, 3100)
  expect(edited.visualCheck?.notes['a']?.text).toBe('Updated after move')
})

test('/visual-check is a dev command in the shared registry', () => {
  const command = commands.find((c) => c.id === 'visual-check')
  expect(command).toMatchObject({ slash: 'visual-check', uses: 'local' })
  const slash = parseSlash('/visual-check')
  expect(slash.kind).toBe('command')
  if (slash.kind === 'command') expect(slash.command.id).toBe('visual-check')
  expect(commandsFor(newSubject('s', 'Subject')).map((c) => c.id)).toContain('visual-check')
})

test('finishing a section opens the next one in place, with no teacher turn', () => {
  let subject = buildVisualCheckSubject(parseVisualCheckContent(manyContent()), 1000)
  const alpha = visualCheckModuleId('alpha')
  const beta = visualCheckModuleId('beta')
  expect(visualCheckSectionAfter(subject, alpha)).toEqual({
    index: 0,
    count: 4,
    next: { id: beta, title: 'Section beta' },
  })
  subject = advanceVisualCheck(subject, alpha)
  const ws = ensureWorkspace(subject)
  const open = ws.modules.filter((m) => m.open && !m.minimized).map((m) => m.id)
  expect(open).toEqual([beta])
  expect(ws.focused).toBe(beta)
  // Nothing was asked of anyone: the thread and the evidence are untouched.
  expect(subject.threads).toEqual(buildVisualCheckSubject(parseVisualCheckContent(manyContent()), 1000).threads)

  const last = visualCheckModuleId('delta')
  expect(visualCheckSectionAfter(subject, last)).toEqual({ index: 3, count: 4 })
  expect(advanceVisualCheck(subject, last)).toBe(subject)
  expect(visualCheckSectionAfter(subject, 'some-teacher-beat')).toBeUndefined()
})

test('new content starts a clean pass and puts away anything the teacher left on the desk', () => {
  let subject = buildVisualCheckSubject(parseVisualCheckContent(manyContent('1')), 1000)
  subject = advanceVisualCheck(subject, visualCheckModuleId('alpha'))
  const ws = ensureWorkspace(subject)
  const stray = { ...ws.modules[1]!, id: 'teacher-beat', open: true }
  subject = { ...subject, workspace: { ...ws, modules: [...ws.modules, stray], focused: 'teacher-beat' } }

  const next = reconcileVisualCheckSubject(subject, parseVisualCheckContent(manyContent('2')), 2000)
  const after = ensureWorkspace(next)
  expect(after.modules.filter((m) => m.open).map((m) => m.id)).toEqual([visualCheckModuleId('alpha')])
  expect(after.focused).toBe(visualCheckModuleId('alpha'))
  expect(after.modules.some((m) => m.id === 'teacher-beat')).toBe(true)
})

test('seeded bank entries arrive once per version and never replace or revive an entry', () => {
  const suggestion = {
    id: 'vc-suggested',
    kind: 'formula' as const,
    title: 'Standard error of the mean',
    body: '$$\\sigma_{\\bar{x}} = \\frac{\\sigma}{\\sqrt{n}}$$',
    source: { kind: 'teacher' as const, label: 'Suggested by the teacher' },
    status: 'unverified' as const,
    by: 'teacher' as const,
    createdAt: 1,
    updatedAt: 1,
  }
  const seeded = (version: string) => parseVisualCheckContent({ ...content(version), seed: { bank: [suggestion] } })
  const first = buildVisualCheckSubject(seeded('1'), 1000)
  expect(first.bank).toEqual([suggestion])
  expect(subjectSchema.safeParse(first).success).toBe(true)

  // Same version: a removed seed stays removed.
  const removed = { ...first, bank: [] }
  expect(reconcileVisualCheckSubject(removed, seeded('1'), 2000).bank).toEqual([])

  // A kept seed is never reset to a suggestion by a new version.
  const kept = { ...first, bank: [{ ...suggestion, status: 'confirmed' as const }] }
  expect(reconcileVisualCheckSubject(kept, seeded('2'), 3000).bank).toEqual(kept.bank)

  // A new version brings a removed seed back for the fresh pass.
  expect(reconcileVisualCheckSubject(removed, seeded('2'), 3000).bank).toEqual([suggestion])

  // A bad seed makes the whole envelope invalid rather than slipping into the bank.
  const bad = parseVisualCheckContent({ ...content('3'), seed: { bank: [{ ...suggestion, status: 'trusted' }] } })
  expect(bad.seedBank).toBeUndefined()
})

test('seeds never duplicate an id or push the bank past its cap', () => {
  const seed = (id: string) => ({
    id,
    kind: 'definition' as const,
    title: id,
    body: 'a seeded note',
    source: { kind: 'teacher' as const, label: 'Suggested by the teacher' },
    status: 'unverified' as const,
    by: 'teacher' as const,
    createdAt: 1,
    updatedAt: 1,
  })
  const twice = parseVisualCheckContent({ ...content('1'), seed: { bank: [seed('same'), seed('same')] } })
  const built = buildVisualCheckSubject(twice, 1000)
  expect(built.bank?.map((entry) => entry.id)).toEqual(['same'])
  expect(subjectSchema.safeParse(built).success).toBe(true)

  const full = { ...built, bank: Array.from({ length: maxBankEntries - 1 }, (_, i) => seed(`full-${i}`)) }
  const two = parseVisualCheckContent({ ...content('2'), seed: { bank: [seed('x'), seed('y')] } })
  const capped = reconcileVisualCheckSubject(full, two, 2000)
  expect(capped.bank).toHaveLength(maxBankEntries)
  expect(capped.bank?.at(-1)?.id).toBe('x')
})

test('checklist ticks are stored per page, sorted, and an empty note is dropped', async () => {
  const { updateVisualCheckNote } = await import('../src/ui/visualCheckLogic')
  const { newSubject } = await import('../src/app')
  let data = newSubject('prentis-visual-check', 'Prentis visual check')
  data = updateVisualCheckNote(data, 'p1', { step: { index: 2, done: true } }, 10)
  data = updateVisualCheckNote(data, 'p1', { step: { index: 0, done: true } }, 11)
  data = updateVisualCheckNote(data, 'p1', { step: { index: 2, done: true } }, 12)
  expect(data.visualCheck!.notes.p1).toEqual({ text: '', at: 12, checked: [0, 2] })
  data = updateVisualCheckNote(data, 'p1', { step: { index: 99, done: true } }, 13)
  expect(data.visualCheck!.notes.p1!.checked).toEqual([0, 2])
  data = updateVisualCheckNote(data, 'p1', { step: { index: 0, done: false } }, 14)
  data = updateVisualCheckNote(data, 'p1', { step: { index: 2, done: false } }, 15)
  expect(data.visualCheck!.notes.p1).toBeUndefined()
})

test('pages accept one or several actions, an area, a where line and steps, and reject bad ones', async () => {
  const { parseVisualCheckContent } = await import('../src/ui/visualCheckLogic')
  const parsed = parseVisualCheckContent({
    version: '4',
    title: 'Check',
    sections: [
      {
        id: 's',
        title: 'S',
        pages: [
          {
            id: 'many',
            title: 'Many',
            check: 'Try it.',
            area: 'Library',
            where: 'Any course',
            steps: ['One', 'Two'],
            open: [{ command: 'settings', label: 'Settings' }, { command: 'sheet' }],
          },
          { id: 'one', title: 'One', check: 'Try it.', open: { command: 'settings' } },
          { id: 'too-many', title: 'Bad', check: 'Try it.', steps: Array.from({ length: 13 }, (_, i) => `s${i}`) },
          { id: 'bad-open', title: 'Bad', check: 'Try it.', open: [{ command: 'not-real' }] },
        ],
      },
    ],
  })
  const [many, one, tooMany, badOpen] = parsed.sections[0]!.pages
  expect(many).toMatchObject({
    kind: 'ok',
    area: 'Library',
    where: 'Any course',
    steps: ['One', 'Two'],
    open: { command: 'settings', label: 'Settings' },
    opens: [{ command: 'settings', label: 'Settings' }, { command: 'sheet' }],
  })
  expect(one).toMatchObject({ kind: 'ok', open: { command: 'settings' }, opens: [{ command: 'settings' }] })
  expect(tooMany!.kind).toBe('error')
  expect(badOpen!.kind).toBe('error')
})

test('jumping puts the current section away and opens the chosen one, and ignores unknown ids', async () => {
  const { buildVisualCheckSubject, jumpToVisualCheckSection, parseVisualCheckContent, visualCheckModuleId } =
    await import('../src/ui/visualCheckLogic')
  const { ensureWorkspace } = await import('../src/app')
  const parsed = parseVisualCheckContent({
    version: '4',
    title: 'Check',
    sections: ['a', 'b', 'c'].map((id) => ({
      id,
      title: id.toUpperCase(),
      pages: [{ id: `${id}-1`, title: id, check: 'Try it.' }],
    })),
  })
  const data = buildVisualCheckSubject(parsed, 1)
  const next = jumpToVisualCheckSection(data, visualCheckModuleId('a'), 'c')
  const open = ensureWorkspace(next).modules.filter((m) => m.open).map((m) => m.id)
  expect(open).toEqual([visualCheckModuleId('c')])
  expect(jumpToVisualCheckSection(data, visualCheckModuleId('a'), 'nope')).toBe(data)
  expect(jumpToVisualCheckSection(data, visualCheckModuleId('a'), 'a')).toBe(data)
})

test('progress counts a page as reviewed only once it has a status', async () => {
  const { parseVisualCheckContent, visualCheckProgress } = await import('../src/ui/visualCheckLogic')
  const parsed = parseVisualCheckContent({
    version: '4',
    title: 'Check',
    sections: [
      { id: 'a', title: 'A', pages: [{ id: 'a-1', title: 'a1', check: 'x' }, { id: 'a-2', title: 'a2', check: 'x' }] },
    ],
  })
  const progress = visualCheckProgress(parsed, {
    version: '4',
    notes: { 'a-1': { text: 'just a note', at: 1, checked: [0] }, 'a-2': { status: 'needs-work', text: '', at: 2 } },
  })
  expect(progress.overall).toEqual({
    total: 2,
    reviewed: 1,
    byStatus: { 'looks-right': 0, 'needs-work': 1, broken: 0, 'cant-test': 0 },
  })
  expect(progress.sections[0]!.firstOpenPageId).toBe('a-1')
})
