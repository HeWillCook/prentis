import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import {
  addModule,
  closeModule,
  createReferenceModule,
  newSubject,
  saveModule,
} from '../src/app'
import { teacherModels, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'

afterEach(() => vi.restoreAllMocks())

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function room(data: Subject) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 1 })),
    save: saved,
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: teacher,
    teach: teacher,
    cancel: vi.fn(async () => {}),
  }
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data, revision: 1 }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
  return { saved, teacher }
}

function subjectWithTwoSaved(): Subject {
  let data = newSubject('s1', 'Differential equations')
  data = addModule(
    data,
    createReferenceModule('saved-a', { title: 'Trig identities', sections: [{ body: 'a' }] }, 1),
  )
  data = saveModule(data, 'saved-a', 2, 'Trig identities · reference sheet').data
  data = closeModule(data, 'saved-a')
  data = addModule(
    data,
    createReferenceModule('saved-b', { title: 'Laplace pairs', sections: [{ body: 'b' }] }, 3),
  )
  data = saveModule(data, 'saved-b', 4, 'Laplace pairs · reference sheet').data
  data = closeModule(data, 'saved-b')
  return data
}

test('undo earlier of two saved removals', async () => {
  const user = userEvent.setup()
  const { saved } = room(subjectWithTwoSaved())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Saved' }, { timeout: 3000 }))
  await user.click(screen.getByRole('button', { name: 'Remove Trig identities · reference sheet from saved' }))
  await user.click(screen.getByRole('button', { name: /Confirm remove/ }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].saved).toHaveLength(1))
  await user.click(screen.getByRole('button', { name: 'Remove Laplace pairs · reference sheet from saved' }))
  await user.click(screen.getByRole('button', { name: /Confirm remove/ }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].saved ?? []).toHaveLength(0))
  await user.click(screen.getByRole('button', { name: 'History' }))
  const rows = await screen.findAllByText(/Removed from saved/)
  const earlier = rows.find((r) => r.textContent?.includes('Trig identities'))!.closest('.module-history-row') as HTMLElement
  await user.click(within(earlier).getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].saved?.map((i) => i.name)).toEqual(['Trig identities · reference sheet']))
})

test('undo earlier of two bank removals from history', async () => {
  const user = userEvent.setup()
  const { saved } = room({
    ...newSubject('stats-1', 'Statistics'),
    bank: [
      entry({ id: 'b1', title: 'MSE', body: 'MSE = 1' }),
      entry({ id: 'b2', title: 'SSE', body: 'SSE = 2' }),
    ],
  })
  const now = Date.now()
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  await user.clear(search)
  const module = search.closest('[data-tile-id]') as HTMLElement
  const a = await within(module).findByRole('article', { name: 'MSE' })
  await user.click(within(a).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank).toHaveLength(1))
  const b = await within(module).findByRole('article', { name: 'SSE' })
  await user.click(within(b).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank).toBeUndefined())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'History' }, { timeout: 3000 }))
  vi.spyOn(Date, 'now').mockReturnValue(now + 60_000)
  const rows = await screen.findAllByText(/Bank entry removed/)
  const earlier = rows.find(row => row.textContent?.includes("MSE"))!.closest('.module-history-row') as HTMLElement
  await user.click(within(earlier).getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank?.map((e) => e.title)).toEqual(['MSE']))
})
