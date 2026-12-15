import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { addModule, createReferenceModule, newSubject, openBankModule } from '../src/app'
import { bankEntry, subject, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { Shell } from '../src/ui/Shell'

function banked(id: string, title: string, body: string): BankEntry {
  return bankEntry.parse({
    id,
    kind: 'formula',
    title,
    body,
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
  })
}

function testRoom() {
  const user = userEvent.setup()
  let a: Subject = addModule(
    { ...newSubject('subject-a', 'Algebra'), bank: [banked('a1', 'A fact', 'a = 1')] },
    createReferenceModule('a-ref', { title: 'A notes', sections: [{ id: 's1', body: 'A notes' }] }, 1),
  )
  const bBase: Subject = { ...newSubject('subject-b', 'Geometry'), bank: [banked('b1', 'B fact', 'b = 2')] }
  const b = openBankModule(bBase, 5).data
  const savedA: Subject[] = []
  const savedB: Subject[] = []
  const hold = <T,>(): Promise<T> => new Promise<T>(() => {})
  const port: StudioPort = {
    list: async () => [
      { id: 'subject-a', name: 'Algebra' },
      { id: 'subject-b', name: 'Geometry' },
    ],
    load: async (id) => ({ data: id === 'subject-a' ? a : b, revision: 1 }),
    save: async (next, revision) => {
      if (next.id === 'subject-a') {
        a = subject.parse(next)
        savedA.push(a)
      } else {
        savedB.push(subject.parse(next))
      }
      return revision + 1
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (share) => (share.id === 'subject-a' ? hold<string>() : share.focus),
    teach: async () => {
      throw new Error('The teacher must not be contacted while Bank actions run.')
    },
    setup: async () => 'ready',
    cancel: async () => {},
  }
  render(<Shell mode="local" studio={port} />)
  return { user, savedA, savedB }
}

test('leaving subject A mid-turn, a Bank removal in subject B changes B only', async () => {
  const { user, savedA, savedB } = testRoom()
  await user.click(await screen.findByRole('button', { name: 'Algebra' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, 'Explain quadratics{Enter}')
  await screen.findByRole('button', { name: 'Stop' })

  // Leave while A's reply is still pending; A stays mounted hidden in the Studio.
  await user.click(screen.getByRole('button', { name: 'Subjects' }))
  await user.click(await screen.findByRole('button', { name: 'Geometry' }))

  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'B fact' })
  await user.click(within(article).getByRole('button', { name: 'Remove' }))

  await waitFor(() => expect(savedB.length).toBeGreaterThan(0))
  expect(savedB.at(-1)?.bank).toBeUndefined()
  expect(savedA.every((data) => data.bank?.some((entry) => entry.id === 'a1'))).toBe(true)
  expect(savedB.at(-1)?.id).toBe('subject-b')
})
