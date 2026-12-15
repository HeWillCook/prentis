import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import {
  addModule,
  createReferenceModule,
  newSubject,
  openModule,
  startSitting,
  subjectItems,
} from '../src/app'
import { bankEntry, subject, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'

function sittingSubject(): Subject {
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
  }
  const item = subjectItems(data).find((i) => i.ref.kind === 'bank')!
  const started = startSitting(data, { now: 10, day: '2026-12-14', id: () => 'sit-1' }, { itemIds: [item.id] })
  // The desk keeps working: reopen the shelved card so its chat is reachable during the sitting.
  return openModule(started.data, 'sheet')
}

test('teacher sends and module chat refuse during a sitting before the provider, keeping the draft', async () => {
  let saved = sittingSubject()
  const preview = vi.fn<StudioPort['preview']>(async (share) => share.focus)
  const teach = vi.fn<StudioPort['teach']>(async () => JSON.stringify({ text: 'Here.' }))
  const previewChat = vi.fn<NonNullable<StudioPort['previewChat']>>(async (share) => share.focus)
  const chat = vi.fn<NonNullable<StudioPort['chat']>>(async () => 'Answer')
  const port: StudioPort = {
    findMaterials: async () => [],
    readMaterial: async () => [],
    list: async () => [saved],
    load: async () => ({ data: saved, revision: 1 }),
    save: async (next, revision) => {
      saved = subject.parse(next)
      return revision + 1
    },
    setup: async () => 'ready',
    preview,
    teach,
    cancel: async () => {},
    previewChat,
    chat,
  }
  const user = userEvent.setup()
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data: saved, revision: 1 }}
      model="gemini-4-neon-medium"
      install="local"
      setup={() => {}}
      home={() => {}}
    />,
  )
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, 'Why does this work?{Enter}')
  expect(await screen.findByText('Messages are off until you submit the sitting.')).toBeVisible()
  expect(box).toHaveValue('Why does this work?')
  expect(preview).not.toHaveBeenCalled()
  expect(teach).not.toHaveBeenCalled()

  await user.click(await screen.findByRole('button', { name: 'Chat about Trig identities' }))
  const chatBox = await screen.findByLabelText('Question about Trig identities')
  await user.type(chatBox, 'What is this?')
  await user.click(screen.getByRole('button', { name: 'Send question' }))
  await waitFor(() => expect(screen.getAllByText('Chat is off until you submit the sitting.').length).toBeGreaterThan(0))
  expect(chatBox).toHaveValue('What is this?')
  expect(previewChat).not.toHaveBeenCalled()
  expect(chat).not.toHaveBeenCalled()
})
