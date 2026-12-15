import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { addModule, createReferenceModule, newSubject, startSitting, subjectItems } from '../src/app'
import { bankEntry, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'

// A surface that throws mid-render must still leave a way out of the sitting.
vi.mock('../src/ui/SittingSurface', () => ({
  SittingSurface: () => {
    throw new Error('The sitting surface failed to render.')
  },
}))

function failingSubject(): Subject {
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
    threads: [{ ...data.threads[0]!, draft: 'Draft survives the failed surface.' }],
  }
  const item = subjectItems(data).find((candidate) => candidate.ref.kind === 'bank')!
  return startSitting(data, { now: 10, day: '2026-12-14', id: () => 'sit-1' }, { itemIds: [item.id] }).data
}

test('a mid-render failure of the sitting surface still offers Abandon, which returns the room with the draft', async () => {
  const user = userEvent.setup()
  const initial = failingSubject()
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
  const fallback = await screen.findByRole('alert')
  expect(fallback).toHaveTextContent('The sitting couldn’t open. Your work is kept in this window.')
  await user.click(screen.getByRole('button', { name: 'Abandon' }))
  const composer = await screen.findByLabelText('Ask the teacher')
  expect(composer).toHaveValue('Draft survives the failed surface.')
  await waitFor(() => expect(saved.sitting?.status).toBe('incomplete'))
})
