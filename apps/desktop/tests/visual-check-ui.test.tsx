import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { subject as subjectSchema, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import { visualCheckContent } from '../src/ui/VisualCheck'
import { buildVisualCheckSubject, parseVisualCheckContent } from '../src/ui/visualCheckLogic'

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

function makeRoom(input: ReturnType<typeof parseVisualCheckContent>) {
  const data = buildVisualCheckSubject(input, 1000)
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

test('Open it runs the page command through the room command path', async () => {
  const user = userEvent.setup()
  const openIndex = visualCheckContent.pages.findIndex((page) => page.kind === 'ok' && !!page.open)
  expect(openIndex).toBeGreaterThanOrEqual(0)
  const room = makeRoom(visualCheckContent)
  render(room.element())
  await screen.findByLabelText('Note for Claude')
  const rail = screen.getByRole('navigation', { name: 'Beat stages' })
  await user.click(within(rail).getAllByRole('button')[openIndex]!)
  await user.click(screen.getByRole('button', { name: 'Open it' }))
  expect(await screen.findByText('Nothing due today.')).toBeVisible()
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
