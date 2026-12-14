import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { newSubject } from '../app'
import { teacherModels, type StudioPort, type Subject } from '../contracts'
import { StudyRoom } from './StudyRoom'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
// The room reads the platform on every keystroke to choose ⌘ or Control.
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

function room(data: Subject) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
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
      initial={{ data, revision: 0 }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
  return { saved, teacher, port }
}

test('⌘, opens Subject settings and Escape returns focus to the message box', async () => {
  const user = userEvent.setup()
  const { teacher, saved } = room(newSubject('s1', 'Differential equations'))
  const draft = screen.getByLabelText('Ask the teacher')
  await user.click(draft)
  await user.keyboard('{Meta>},{/Meta}')
  expect(await screen.findByRole('dialog', { name: 'Subject settings' })).toBeVisible()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(draft).toHaveFocus()
  expect(teacher).not.toHaveBeenCalled()
  expect(saved).not.toHaveBeenCalled()
})

test('/settings opens the same panel without a teacher request', async () => {
  const user = userEvent.setup()
  const { teacher } = room(newSubject('s1', 'Differential equations'))
  const draft = screen.getByLabelText('Ask the teacher')
  await user.click(draft)
  await user.keyboard('/settings')
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('dialog', { name: 'Subject settings' })).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})

test('saving packs is announced like every other saved change', async () => {
  const user = userEvent.setup()
  room(newSubject('s1', 'Differential equations'))
  await user.keyboard('{Meta>},{/Meta}')
  await user.click(screen.getByRole('checkbox', { name: 'Math & statistics' }))
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  expect(screen.getByText('Packs chosen. Undo is in History.')).toBeVisible()
})

test('saving core only inside the room warns first, then saves the empty list', async () => {
  const user = userEvent.setup()
  const { saved, teacher } = room({ ...newSubject('s1', 'Differential equations'), packs: ['chemistry'] })
  await user.keyboard('{Meta>},{/Meta}')
  await user.click(screen.getByRole('checkbox', { name: 'Chemistry' }))
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  expect(screen.getByRole('alert')).toHaveTextContent(/core only/i)
  expect(saved).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Save core only' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].packs).toEqual([]))
  expect(teacher).not.toHaveBeenCalled()
})

test('saving a class-contract constant is one saved change whose Undo restores no contract', async () => {
  const user = userEvent.setup()
  const { saved, teacher } = room(newSubject('s1', 'Physics'))
  await user.keyboard('{Meta>},{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Subject settings' })
  await user.click(within(dialog).getByRole('button', { name: 'Add constant' }))
  await user.type(within(dialog).getByLabelText('Constant'), 'g')
  await user.type(within(dialog).getByLabelText('Value'), '9.8')
  await user.click(within(dialog).getByRole('button', { name: 'Save contract' }))
  await waitFor(() =>
    expect(saved.mock.calls.at(-1)?.[0].contract?.constants).toEqual([{ name: 'g', value: '9.8' }]),
  )
  expect(within(dialog).getByRole('status')).toHaveTextContent('Class contract saved. Undo is in History.')
  // The disclosure follows the saved contract, not the draft.
  expect(within(dialog).getByText('g = 9.8')).toBeVisible()
  await user.click(within(dialog).getByRole('button', { name: 'Done' }))
  expect(screen.getByText('Class contract saved')).toBeVisible()
  expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].contract).toBeUndefined())
  expect(teacher).not.toHaveBeenCalled()
})

test('editing the class contract never asks the teacher', async () => {
  const user = userEvent.setup()
  const { teacher, saved } = room(newSubject('s1', 'Physics'))
  await user.keyboard('{Meta>},{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Subject settings' })
  await user.click(within(dialog).getByText('Essay'))
  await user.type(within(dialog).getByLabelText('Citation style'), 'APA 7th')
  await user.click(within(dialog).getByRole('button', { name: 'Save contract' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].contract?.essay).toEqual({ citationStyle: 'APA 7th' }))
  expect(teacher).not.toHaveBeenCalled()
})

test('⌘, does nothing while another dialog is open', async () => {
  const user = userEvent.setup()
  room(newSubject('s1', 'Differential equations'))
  await user.keyboard('{Meta>}k{/Meta}')
  expect(await screen.findByRole('dialog', { name: 'Commands' })).toBeVisible()
  await user.keyboard('{Meta>},{/Meta}')
  expect(screen.queryByRole('dialog', { name: 'Subject settings' })).not.toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: 'Commands' })).toBeVisible()
})

test('saving packs is a local change whose Undo in History restores the legacy state', async () => {
  const user = userEvent.setup()
  const { teacher, saved } = room(newSubject('s1', 'Differential equations'))
  await user.keyboard('{Meta>},{/Meta}')
  await user.click(screen.getByRole('checkbox', { name: 'Math & statistics' }))
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  const dialog = await screen.findByRole('dialog', { name: 'Subject settings' })
  expect(within(dialog).getByRole('status')).toHaveTextContent('Packs saved. Undo is in History.')
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].packs).toEqual(['math-stats']))
  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.getByText('Packs chosen')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].packs).toBeUndefined())
  await user.keyboard('{Meta>},{/Meta}')
  expect(screen.getByText(/Not chosen yet: the teacher gets every tool/)).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})
