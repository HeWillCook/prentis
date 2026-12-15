import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { closeModule, newSubject, openModule } from '../src/app'
import { subject as subjectSchema, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import {
  VisualCheckPanel,
  runVisualCheckCommand,
  visualCheckContent,
} from '../src/ui/VisualCheck'
import {
  buildVisualCheckSubject,
  parseVisualCheckContent,
  visualCheckModuleId,
  visualCheckPages,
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

function makeRoom(input: ReturnType<typeof parseVisualCheckContent>, override?: Subject) {
  const data = override ?? buildVisualCheckSubject(input, 1000)
  let current: Subject = data
  let revision = 1
  const saved: Subject[] = []
  const port: StudioPort = {
    list: async () => [{ id: current.id, name: current.name }],
    load: async () => ({ data: subjectSchema.parse(current), revision }),
    save: async (next, expected) => {
      if (expected !== revision) throw Error('stale')
      current = subjectSchema.parse(next)
      saved.push(current)
      revision += 1
      return revision
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready',
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
  const element = () => (
    <StudyRoom
      port={port}
      saves={new Map()}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data: current, revision }}
      model="gemini-4-neon-medium"
      install="local"
      setup={() => {}}
      home={() => {}}
    />
  )
  return { data, port, saved, current: () => current, revision: () => revision, element }
}

test('visual check notes autosave, restore with the subject, and Done reviewing stamps a time', async () => {
  const user = userEvent.setup()
  const room = makeRoom(parseVisualCheckContent(content()))
  const first = render(room.element())
  const note = await screen.findByLabelText('Note for Claude')
  await user.click(screen.getByRole('button', { name: 'Needs work' }))
  await user.type(note, 'Spacing is tight')
  await waitFor(
    () =>
      expect(room.current().visualCheck?.notes['formula-page']).toMatchObject({
        status: 'needs-work',
        text: 'Spacing is tight',
      }),
    { timeout: 3000 },
  )
  expect(room.saved.length).toBeGreaterThan(0)

  first.unmount()
  render(room.element())
  expect(await screen.findByLabelText('Note for Claude')).toHaveValue('Spacing is tight')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Needs work' })).toHaveAttribute('aria-pressed', 'true'),
  )

  await user.click(screen.getByRole('button', { name: 'Stage 3: Review' }))
  expect(screen.getByLabelText('Note for Claude')).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Done reviewing' }))
  await waitFor(() => expect(typeof room.current().visualCheck?.doneAt).toBe('number'), { timeout: 3000 })
  expect(room.current().visualCheck?.notes['formula-page']?.text).toBe('Spacing is tight')
})

test('blurring the note textarea flushes the subject save before the autosave timer', async () => {
  const user = userEvent.setup()
  const room = makeRoom(parseVisualCheckContent(content()))
  const view = render(room.element())
  const note = await screen.findByLabelText('Note for Claude')
  await user.type(note, 'Written right before reload')
  await user.tab()
  view.unmount()
  await waitFor(
    () =>
      expect(
        room.saved.some(
          (saved) => saved.visualCheck?.notes['formula-page']?.text === 'Written right before reload',
        ),
      ).toBe(true),
    { timeout: 1500 },
  )
})

test('Open it runs the page command through the room command path', async () => {
  const user = userEvent.setup()
  const content = parseVisualCheckContent({
    version: '1',
    title: 'Open check',
    sections: [
      {
        id: 'open',
        title: 'Open',
        pages: [
          { id: 'look', title: 'Look', check: 'Look first.' },
          // The review panel reads `open` from the checked-in content by page id.
          { id: 'sheet', title: 'Sheet', check: 'Open the sheet.', open: { command: 'sheet' } },
        ],
      },
    ],
  })
  const room = makeRoom(content)
  render(room.element())
  await screen.findByLabelText('Note for Claude')
  const rail = screen.getByRole('navigation', { name: 'Beat stages' })
  await user.click(within(rail).getAllByRole('button')[1]!)
  await user.click(screen.getByRole('button', { name: 'Open it' }))
  expect(await screen.findByRole('region', { name: 'Sheet preview' })).toBeVisible()
})

test('an invalid page renders an error page listing its zod issues', async () => {
  const user = userEvent.setup()
  const room = makeRoom(
    parseVisualCheckContent({
      version: '1',
      title: 'Broken check',
      pages: [
        {
          id: 'formula-page',
          title: 'Formula',
          check: 'Look.',
          blocks: [{ kind: 'formula', id: 'f1', latex: 'y = 1' }],
        },
        {
          id: 'bad-page',
          title: 'Bad',
          check: 'Look.',
          blocks: [{ kind: 'formula', id: 'f', latex: '' }],
        },
      ],
    }),
  )
  render(room.element())
  await screen.findByLabelText('Note for Claude')
  await user.click(screen.getByRole('button', { name: 'Stage 2: Invalid page: Bad' }))
  expect((await screen.findAllByText(/blocks\.0\.latex/)).length).toBeGreaterThan(0)
  expect(screen.getAllByText(/bad-page/).length).toBeGreaterThan(0)
})

test('Done reviewing appears only on the final section last page', () => {
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Many sections',
    sections: [
      {
        id: 'one',
        title: 'One',
        pages: [
          { id: 'one-1', title: 'One 1', check: 'Check one 1.' },
          { id: 'one-2', title: 'One 2', check: 'Check one 2.' },
        ],
      },
      {
        id: 'two',
        title: 'Two',
        pages: [
          { id: 'two-1', title: 'Two 1', check: 'Check two 1.' },
          { id: 'two-2', title: 'Two 2', check: 'Check two 2.' },
        ],
      },
    ],
  })
  const base = {
    content: parsed,
    stageCount: 2,
    review: { version: '1', notes: {} },
    onChangeNote: () => {},
    onDone: () => {},
    onOpen: () => {},
  }
  const { rerender } = render(<VisualCheckPanel {...base} pageId="one-2" stageIndex={1} />)
  expect(screen.queryByRole('button', { name: 'Done reviewing' })).toBeNull()

  rerender(<VisualCheckPanel {...base} pageId="two-1" stageIndex={0} />)
  expect(screen.queryByRole('button', { name: 'Done reviewing' })).toBeNull()

  rerender(<VisualCheckPanel {...base} pageId="two-2" stageIndex={1} />)
  expect(screen.getByRole('button', { name: 'Done reviewing' })).toBeVisible()

  rerender(<VisualCheckPanel {...base} pageId="one-1" stageIndex={0} />)
  expect(screen.queryByRole('button', { name: 'Done reviewing' })).toBeNull()
})

test('StudyRoom shows the review panel on section modules and Done only on the final section', async () => {
  const user = userEvent.setup()
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Many sections',
    sections: [
      {
        id: 'one',
        title: 'One',
        pages: [
          { id: 'one-1', title: 'One 1', check: 'Check one 1.' },
          { id: 'one-2', title: 'One 2', check: 'Check one 2.' },
        ],
      },
      {
        id: 'two',
        title: 'Two',
        pages: [
          { id: 'two-1', title: 'Two 1', check: 'Check two 1.' },
          { id: 'two-2', title: 'Two 2', check: 'Check two 2.' },
        ],
      },
    ],
  })
  const initial = buildVisualCheckSubject(parsed, 1000)
  const focusedFinal = openModule(
    closeModule(initial, visualCheckModuleId('one')),
    visualCheckModuleId('two'),
  )
  const room = makeRoom(parsed, focusedFinal)
  render(room.element())
  await screen.findByLabelText('Note for Claude')
  expect(screen.queryByRole('button', { name: 'Done reviewing' })).toBeNull()
  await user.click(screen.getByRole('button', { name: /Stage 2/ }))
  expect(await screen.findByRole('button', { name: 'Done reviewing' })).toBeVisible()
})

test('runVisualCheckCommand never locally edits a real subject matched only by name', async () => {
  const real = newSubject('real-id', 'Prentis visual check')
  const rows = new Map<string, { data: Subject; revision: number }>([
    [real.id, { data: real, revision: 2 }],
  ])
  const saved: string[] = []
  const port: StudioPort = {
    list: async () => [...rows.values()].map((row) => ({ id: row.data.id, name: row.data.name })),
    load: async (id) => {
      const row = rows.get(id)
      if (!row) throw Error('missing')
      return { data: subjectSchema.parse(row.data), revision: row.revision }
    },
    save: async (data, revision) => {
      const parsed = subjectSchema.parse(data)
      saved.push(parsed.id)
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
  const edit = vi.fn()
  const say = vi.fn()
  const fail = vi.fn()
  await runVisualCheckCommand({ subject: real, port, edit, say, fail })
  expect(edit).not.toHaveBeenCalled()
  expect(saved).toEqual(['prentis-visual-check'])
  expect(rows.get('real-id')).toEqual({ data: real, revision: 2 })
})

test('runVisualCheckCommand refuses to write a folder-backed local subject', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const contentFile = parseVisualCheckContent(content('1'))
    const base = buildVisualCheckSubject(contentFile, 1000)
    const folderBacked: Subject = {
      ...base,
      sources: [
        {
          id: 'source-1',
          name: 'notes.pdf',
          disk: { path: 'notes.pdf', size: 12, stamp: 'stamp' },
        },
      ],
    }
    const saved: string[] = []
    const port: StudioPort = {
      list: async () => [{ id: folderBacked.id, name: folderBacked.name }],
      load: async () => ({ data: folderBacked, revision: 1 }),
      save: async (data) => {
        saved.push(data.id)
        return 2
      },
      findMaterials: async () => [],
      readMaterial: async () => [],
      setup: async () => 'ready',
      preview: async () => '',
      teach: async () => '',
      cancel: async () => {},
    }
    const edit = vi.fn()
    await runVisualCheckCommand({
      subject: folderBacked,
      port,
      edit,
      say: vi.fn(),
      fail: vi.fn(),
    })
    expect(edit).not.toHaveBeenCalled()
    expect(saved).toHaveLength(0)
    expect(warn).toHaveBeenCalled()
  } finally {
    warn.mockRestore()
  }
})

test('the forward button walks the sections locally and never asks the teacher', async () => {
  const user = userEvent.setup()
  const parsed = parseVisualCheckContent({
    version: '1',
    title: 'Two sections',
    sections: [
      { id: 'one', title: 'One', pages: [{ id: 'one-1', title: 'One 1', check: 'Check one 1.' }] },
      { id: 'two', title: 'Two', pages: [{ id: 'two-1', title: 'Two 1', check: 'Check two 1.' }] },
    ],
  })
  const room = makeRoom(parsed)
  const teach = vi.fn(room.port.teach)
  room.port.teach = teach
  render(room.element())
  const first = await screen.findByRole('article', { name: 'Visual check 1/2 · One' })
  expect(within(first).queryByRole('button', { name: /Next beat|Try another problem/ })).toBeNull()
  await user.click(within(first).getByRole('button', { name: 'Next section · Two' }))
  const second = await screen.findByRole('article', { name: 'Visual check 2/2 · Two' })
  expect(screen.queryByRole('article', { name: 'Visual check 1/2 · One' })).toBeNull()
  expect(within(second).queryByRole('button', { name: /Next section|Next beat/ })).toBeNull()
  expect(teach).not.toHaveBeenCalled()
})

const trial4Content = () =>
  parseVisualCheckContent({
    version: '4',
    title: 'Upgraded check',
    sections: [
      {
        id: 'bank',
        title: 'Bank',
        pages: [
          {
            id: 'bank-undo',
            title: 'Undo in place',
            check: 'Remove an entry.',
            area: 'Bank',
            where: 'In your ISYE 3770 course',
            steps: ['Open the Bank', 'Remove an entry', 'Press Undo on the same row'],
            open: [
              { command: 'notebook', label: 'Open the Bank' },
              { command: 'settings' },
            ],
          },
          { id: 'bank-two', title: 'Second', check: 'Second page.' },
        ],
      },
      {
        id: 'today',
        title: 'Today',
        pages: [{ id: 'today-bar', title: 'Bar', check: 'Look at the bar.' }],
      },
    ],
  })

test('the upgraded panel shows the area, where to test, a checklist and every action', async () => {
  const user = userEvent.setup()
  const parsed = trial4Content()
  const changes: unknown[] = []
  const opened: string[] = []
  render(
    <VisualCheckPanel
      content={parsed}
      pageId="bank-undo"
      stageIndex={0}
      stageCount={2}
      review={{ version: '4', notes: { 'bank-undo': { text: '', at: 1, checked: [1] } } }}
      onChangeNote={(pageId, patch) => changes.push({ pageId, patch })}
      onDone={() => {}}
      onOpen={(command) => opened.push(command)}
    />,
  )
  expect(screen.getByText('Bank', { selector: '.visual-check-area' })).toBeVisible()
  expect(screen.getByText(/In your ISYE 3770 course/)).toBeVisible()
  expect(screen.getByText('Section 1 of 2 · Page 1 of 2')).toBeVisible()
  expect(screen.getByText('Checklist · 1 of 3 done')).toBeVisible()
  const boxes = screen.getAllByRole('checkbox')
  expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([false, true, false])
  await user.click(screen.getByRole('checkbox', { name: 'Press Undo on the same row' }))
  expect(changes).toEqual([{ pageId: 'bank-undo', patch: { step: { index: 2, done: true } } }])
  await user.click(screen.getByRole('button', { name: 'Open the Bank' }))
  await user.click(screen.getByRole('button', { name: 'Open settings' }))
  expect(opened).toEqual(['notebook', 'settings'])
  await user.click(screen.getByRole('button', { name: 'Couldn’t test' }))
  expect(changes.at(-1)).toEqual({ pageId: 'bank-undo', patch: { status: 'cant-test' } })
})

test('the progress list tallies every section and jumps to the next one with unreviewed pages', async () => {
  const user = userEvent.setup()
  const parsed = trial4Content()
  const jumps: string[] = []
  render(
    <VisualCheckPanel
      content={parsed}
      pageId="bank-two"
      stageIndex={1}
      stageCount={2}
      review={{
        version: '4',
        notes: {
          'bank-undo': { status: 'broken', text: 'no undo', at: 1 },
          'bank-two': { status: 'cant-test', text: '', at: 2 },
        },
      }}
      onChangeNote={() => {}}
      onDone={() => {}}
      onOpen={() => {}}
      onJump={(id) => jumps.push(id)}
    />,
  )
  expect(screen.getByText('Overall: 2 of 3 reviewed · 1 broken · 1 couldn’t test')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Go to Bank' })).toBeNull()
  await user.click(screen.getByText(/^Overall:/))
  await user.click(screen.getByRole('button', { name: 'Go to Today' }))
  await user.click(screen.getByRole('button', { name: /Go to the first unreviewed section · Today/ }))
  expect(jumps).toEqual(['today', 'today'])
})
