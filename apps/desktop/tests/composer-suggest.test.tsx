import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import { bankEntry, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const variance: BankEntry = bankEntry.parse({
  id: 'b-var',
  kind: 'formula',
  title: 'Variance',
  body: 'Var(X) = E[X²] − (E[X])²',
  source: { kind: 'learner', label: 'From my notes' },
  status: 'confirmed',
  by: 'learner',
  createdAt: 1,
  updatedAt: 1,
})

const unconfirmed: BankEntry = bankEntry.parse({
  ...variance,
  id: 'b-var-draft',
  title: 'Variance rule of thumb',
  body: 'Variance is the average squared deviation.',
  source: { kind: 'teacher', label: 'From the teacher' },
  status: 'unverified',
  by: 'teacher',
})

function room(data: Subject, reply?: () => Promise<string>) {
  const teach = vi.fn(
    reply ??
      (async () => {
        throw Error('The teacher must not be contacted.')
      }),
  )
  const cancel = vi.fn(async () => {})
  const preview = vi.fn(async (share: { focus: string }) => share.focus)
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
    save: vi.fn(async (_data: Subject, revision: number) => revision + 1),
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview,
    teach,
    cancel,
  }
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data, revision: 0 }}
      model="gemini-4-neon-medium"
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
  return { teach, cancel, preview }
}

test('/f variance opens the highlighted confirmed bank entry in the Bank module and never asks the teacher', async () => {
  const user = userEvent.setup()
  const { teach, preview } = room({ ...newSubject('stats', 'Statistics'), bank: [unconfirmed, variance] })
  await screen.findByRole('region', { name: 'Today' })
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f var')
  const list = await screen.findByRole('listbox', { name: 'Bank matches' })
  expect(within(list).getByRole('option', { name: /Variance/ })).toBeVisible()
  expect(within(list).queryByText('Variance rule of thumb')).toBeNull()
  await user.keyboard('{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'Variance' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())
  expect(article.textContent).toContain('Var(X) = E[X²] − (E[X])²')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('')
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()
})

test('filtering to /note and pressing Enter runs the slash command from the suggestion list', async () => {
  const user = userEvent.setup()
  const { teach } = room(newSubject('calc', 'Calculus'))
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/note')
  expect(screen.getByRole('option', { name: /Open the Notebook/ })).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('dialog', { name: 'Notebook' })).toBeVisible()
  expect(box).toHaveValue('')
  expect(teach).not.toHaveBeenCalled()
})

test('/f variance with no bank matches offers only the Bank row, and Enter opens the Bank searching', async () => {
  const user = userEvent.setup()
  const { teach, preview } = room({ ...newSubject('stats', 'Statistics'), bank: [] })
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f variance')
  const list = screen.getByRole('listbox', { name: 'Bank matches' })
  expect(within(list).getAllByRole('option')).toHaveLength(1)
  expect(within(list).getByText('your bank is empty')).toBeVisible()
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('searchbox', { name: 'Search the bank' })).toHaveValue('variance')
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()
})

test('blurring the composer hides suggestions so Esc stops the reply with no stale list', async () => {
  const user = userEvent.setup()
  const { teach, cancel } = room(newSubject('calc', 'Calculus'), () => new Promise<string>(() => {}))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Why?{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/rev')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  fireEvent.blur(box)
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1))
})

test('a /f match chosen after stopping a reply clears both draft and nextDraft', async () => {
  const user = userEvent.setup()
  const { teach, preview } = room(
    { ...newSubject('stats', 'Statistics'), bank: [variance] },
    () => new Promise<string>(() => {}),
  )
  await screen.findByRole('region', { name: 'Today' })
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, 'Why?{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  await user.type(box, '/f var')
  await user.click(await screen.findByRole('button', { name: 'Stop' }))
  const list = await screen.findByRole('listbox', { name: 'Bank matches' })
  expect(within(list).getByRole('option', { name: /Variance/ })).toBeVisible()
  await user.keyboard('{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'Variance' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('')
  expect(screen.queryByRole('listbox', { name: 'Bank matches' })).toBeNull()
  expect(teach).toHaveBeenCalledTimes(1)
  expect(preview).toHaveBeenCalledTimes(1)
})

test('the first Esc only closes the slash list; a second Esc still stops a reply', async () => {
  const user = userEvent.setup()
  const { teach, cancel } = room(newSubject('calc', 'Calculus'), () => new Promise<string>(() => {}))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Why?{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/rev')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
  expect(box).toHaveValue('/rev')
  expect(cancel).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1))
})
