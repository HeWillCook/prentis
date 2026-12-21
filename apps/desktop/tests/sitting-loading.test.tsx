import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { addModule, createReferenceModule, newSubject, startSitting, subjectItems } from '../src/app'
import { bankEntry, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'

// A sleeping lazy chunk must never trap the learner in the sitting: the import never
// resolves, so only the Suspense fallback and its Abandon path are reachable.
vi.mock('../src/ui/SittingSurface', () => new Promise<never>(() => {}))

function loadingSubject(): Subject {
  const entry = bankEntry.parse({
    id: 'b-sheet',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    topic: 'algebra',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
  })
  let data = addModule(
    newSubject('calc', 'Calculus'),
    createReferenceModule('sheet', { title: 'Trig identities', sections: [{ body: 'sin^2 x + cos^2 x = 1' }] }, 1),
  )
  data = {
    ...data,
    contract: { exam: { date: '2026-12-20' } },
    bank: [entry],
    sheet: { entryIds: ['b-sheet'], updatedAt: 1 },
    threads: [{ ...data.threads[0]!, draft: 'Draft survives the waiting chunk.' }],
  }
  const item = subjectItems(data).find((candidate) => candidate.ref.kind === 'bank')!
  return startSitting(data, { now: 10, day: '2026-12-14', id: () => 'sit-1' }, { itemIds: [item.id] }).data
}

test('a never-resolving sitting chunk still shows Abandon, which confirms and returns the room', async () => {
  const user = userEvent.setup()
  const initial = loadingSubject()
  let saved = initial
  const port: StudioPort = {
    findMaterials: async () => [],
    readMaterial: async () => [],
    list: async () => [saved],
    load: async () => ({ data: saved, revision: 1 }),
    save: async (next, revision) => {
      saved = next
      return revision + 1
    },
    setup: async () => 'ready',
    preview: vi.fn<StudioPort['preview']>(async (share) => share.focus),
    teach: vi.fn<StudioPort['teach']>(async () => JSON.stringify({ text: 'Here.' })),
    cancel: async () => {},
  }
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data: initial, revision: 1 }}
      model="gemini-4-neon-medium"
      install="local"
      setup={() => {}}
      home={() => {}}
    />,
  )
  expect(await screen.findByText('Opening sitting…')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Abandon' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Abandon' }))
  const confirm = await screen.findByRole('dialog', { name: 'Abandon the sitting?' })
  await user.click(within(confirm).getByRole('button', { name: 'Abandon sitting' }))
  const composer = await screen.findByLabelText('Ask the teacher')
  expect(composer).toHaveValue('Draft survives the waiting chunk.')
  expect(screen.queryByText('Opening sitting…')).not.toBeInTheDocument()
  await waitFor(() => expect(saved.sitting?.status).toBe('incomplete'))
})
