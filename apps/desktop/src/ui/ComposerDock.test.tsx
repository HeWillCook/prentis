import { useRef, useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { bankEntryDetail, commands, type Command } from '../app'
import { bankEntry, type BankEntry } from '../contracts'
import { ComposerDock } from './ComposerDock'

function entry(over: Partial<BankEntry> & Pick<BankEntry, 'id' | 'title' | 'body'>): BankEntry {
  return bankEntry.parse({
    kind: 'formula',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  })
}

const variance = entry({ id: 'b-var', title: 'Variance', body: 'Var(X) = E[X²] − (E[X])²' })
const unconfirmedVariance = entry({
  id: 'b-var-rule',
  title: 'Variance rule of thumb',
  body: 'Variance usually shrinks with more samples.',
  status: 'unverified',
})

type Overrides = {
  initial?: string
  bank?: readonly BankEntry[]
  runCommand?: (command: Command, arg: string) => void
  openBankEntry?: (entry: BankEntry, query: string) => void
  unavailableCommand?: (id: Command['id']) => string | undefined
  submit?: (mode: 'send' | 'start' | 'steer') => void
}

function Harness({
  initial = '',
  bank = [],
  runCommand = vi.fn(),
  openBankEntry = vi.fn(),
  unavailableCommand,
  submit = vi.fn(),
}: Overrides) {
  const [draft, setDraft] = useState(initial)
  const input = useRef<HTMLTextAreaElement>(null)
  return (
    <ComposerDock
      input={input}
      modelLabel="Model"
      showBench={false}
      hasBoard={false}
      hasNext={false}
      library={false}
      rawCount={0}
      unavailable={0}
      refs={[]}
      draft={draft}
      compose={setDraft}
      locked={false}
      busy={false}
      sending={false}
      hasCurrentRequest={false}
      full={false}
      canStart={false}
      hasAnswer={false}
      included={false}
      entryInput=""
      includeWork={() => {}}
      openMaterials={() => {}}
      openModel={() => {}}
      submit={submit}
      stop={() => {}}
      items={[]}
      commands={commands}
      runCommand={runCommand}
      unavailableCommand={unavailableCommand}
      bank={bank}
      openBankEntry={openBankEntry}
    />
  )
}

test('typing / opens a combobox list of commands and announces the count politely', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const box = screen.getByLabelText('Ask the teacher')
  expect(box.getAttribute('placeholder')).toContain('/ for commands')

  await user.type(box, '/')
  const list = screen.getByRole('listbox', { name: 'Commands' })
  expect(within(list).getAllByRole('option').length).toBe(commands.length)
  expect(box).toHaveAttribute('role', 'combobox')
  expect(box).toHaveAttribute('aria-expanded', 'true')
  expect(box).toHaveAttribute('aria-controls', list.id)
  const selected = within(list).getByRole('option', { selected: true })
  expect(box).toHaveAttribute('aria-activedescendant', selected.id)
  const count = screen.getByRole('status')
  expect(count).toHaveAttribute('aria-live', 'polite')
  expect(count).toHaveTextContent(String(commands.length) + ' commands')
})

test('/re filters to review and keeps the palette’s matcher order', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/re')
  expect(screen.getByRole('option', { name: /Start today’s review/ })).toBeVisible()
  expect(screen.queryByRole('option', { name: /Open a file or saved item/ })).toBeNull()
  // The shared matcher still ranks /back before "Find in your bank" for "ba".
  await user.clear(box)
  await user.type(box, '/ba')
  const options = screen.getAllByRole('option')
  expect(options[0]).toHaveAccessibleName(/Return to my work/)
  expect(screen.getByRole('option', { name: /Find in your bank/ })).toBeVisible()
})

test('↓ then Enter on a no-argument command runs it and clears the draft', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  render(<Harness runCommand={run} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/')
  // /open, /find, /save, /rename, /notebook
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}')
  expect(screen.getByRole('option', { name: /Open the Notebook/ })).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Enter}')
  expect(run).toHaveBeenCalledWith(expect.objectContaining({ id: 'notebook' }), '')
  expect(box).toHaveValue('')
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
})

test('Tab on an argument command inserts "/f " and leaves the caret ready for the query', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const box = screen.getByLabelText('Ask the teacher') as HTMLTextAreaElement
  await user.type(box, '/f')
  await user.keyboard('{Tab}')
  await waitFor(() => expect(box).toHaveValue('/f '))
  await waitFor(() => expect(box.selectionStart).toBe(3))
  expect(box.selectionEnd).toBe(3)
  expect(box).toHaveFocus()
})

test('/f variance shows confirmed bank matches and Enter opens the highlighted entry', async () => {
  const user = userEvent.setup()
  const open = vi.fn()
  render(<Harness bank={[unconfirmedVariance, variance]} openBankEntry={open} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f variance')
  const list = screen.getByRole('listbox', { name: 'Bank matches' })
  const option = within(list).getByRole('option', { name: /Variance/ })
  expect(option).toHaveAccessibleName(new RegExp(bankEntryDetail(variance)))
  expect(within(list).queryByText('Variance rule of thumb')).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('1 bank match')
  await user.keyboard('{Enter}')
  expect(open).toHaveBeenCalledWith(variance, 'variance')
  expect(box).toHaveValue('/f variance')
})

test('bank matches stop at five and hover or click selects a row', async () => {
  const user = userEvent.setup()
  const open = vi.fn()
  const bank = Array.from({ length: 7 }, (_, index) =>
    entry({
      id: 'b-' + index,
      title: 'Variance ' + (index + 1),
      body: 'Variance note ' + index,
    }),
  )
  render(<Harness bank={bank} openBankEntry={open} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f variance')
  const options = screen.getAllByRole('option')
  expect(options).toHaveLength(5)
  fireEvent.mouseMove(options[2]!)
  expect(options[2]).toHaveAttribute('aria-selected', 'true')
  await user.click(options[2]!)
  expect(open).toHaveBeenCalledWith(bank[2], 'variance')
})

test('Esc closes the list without clearing the draft', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  const submit = vi.fn()
  render(<Harness runCommand={run} submit={submit} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/rev')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
  expect(box).toHaveValue('/rev')
  expect(run).not.toHaveBeenCalled()
  expect(submit).not.toHaveBeenCalled()
  // A second Esc is not consumed by the closed list.
  await user.keyboard('{Escape}')
  expect(box).toHaveValue('/rev')
})

test('//text never opens or runs a command', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  render(<Harness runCommand={run} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '//hi')
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
  expect(screen.getByText(/Sends a message that starts with/)).toBeVisible()
  expect(run).not.toHaveBeenCalled()
})

test('composition never selects a suggestion, and Shift+Enter still adds a line', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  const open = vi.fn()
  render(<Harness bank={[variance]} runCommand={run} openBankEntry={open} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/no')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  fireEvent.compositionStart(box)
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(run).not.toHaveBeenCalled()
  expect(box).toHaveValue('/no')
  fireEvent.compositionEnd(box)
  fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
  expect(run).not.toHaveBeenCalled()
  await user.clear(box)
  await user.type(box, '/f variance')
  fireEvent.compositionStart(box)
  fireEvent.keyDown(box, { key: 'Enter' })
  fireEvent.compositionEnd(box)
  expect(open).not.toHaveBeenCalled()
  expect(box).toHaveValue('/f variance')
  // Shift+Enter is never a selection; the browser inserts a line instead.
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
  expect(open).not.toHaveBeenCalled()
  expect(run).not.toHaveBeenCalled()
})

test('unavailable commands stay listed, disabled, with the existing reason', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  render(
    <Harness
      runCommand={run}
      unavailableCommand={(id) => (id === 'notebook' ? 'Wait for the current reply to finish.' : undefined)}
    />,
  )
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/note')
  const option = screen.getByRole('option', { name: /Open the Notebook/ })
  expect(option).toHaveAttribute('aria-disabled', 'true')
  expect(within(option).getByText('Wait for the current reply to finish.')).toBeVisible()
  await user.keyboard('{Enter}')
  expect(run).not.toHaveBeenCalled()
  expect(box).toHaveValue('/note')
})
