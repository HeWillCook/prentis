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
  bankUnavailable?: string
  submit?: (mode: 'send' | 'start' | 'steer') => void
}

function Harness({
  initial = '',
  bank = [],
  runCommand = vi.fn(),
  openBankEntry = vi.fn(),
  unavailableCommand,
  bankUnavailable,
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
      bankUnavailable={bankUnavailable}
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

test('filtering to a no-argument command and pressing Enter runs it once and clears the draft', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  render(<Harness runCommand={run} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/note')
  expect(screen.getByRole('option', { name: /Open the Notebook/ })).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Enter}')
  expect(run).toHaveBeenCalledTimes(1)
  expect(run).toHaveBeenCalledWith(expect.objectContaining({ id: 'notebook' }), '')
  expect(box).toHaveValue('')
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
})

test('exact /review with the list open runs once on Enter', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  const submit = vi.fn()
  render(<Harness runCommand={run} submit={submit} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/review')
  expect(screen.getByRole('option', { name: /Start today’s review/ })).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Enter}')
  expect(run).toHaveBeenCalledTimes(1)
  expect(run).toHaveBeenCalledWith(expect.objectContaining({ id: 'review' }), '')
  expect(submit).not.toHaveBeenCalled()
  expect(box).toHaveValue('')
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
  // Five entries, then the row that opens the whole Bank.
  expect(options).toHaveLength(6)
  expect(options[5]).toHaveTextContent('Search the Bank for “variance”')
  fireEvent.mouseMove(options[2]!)
  expect(options[2]).toHaveAttribute('aria-selected', 'true')
  await user.click(options[2]!)
  expect(open).toHaveBeenCalledWith(bank[2], 'variance')
})

test('/f lists working-set (pinned) entries first, then the rest in recency order', async () => {
  const user = userEvent.setup()
  const pinnedOld = entry({
    id: 'b-pinned',
    title: 'Pinned variance',
    body: 'Var(X) = 2',
    pinned: true,
    createdAt: 1,
    updatedAt: 1,
  })
  const newer = entry({
    id: 'b-new',
    title: 'Newer variance',
    body: 'Var(X) = 3',
    createdAt: 9,
    updatedAt: 9,
  })
  render(<Harness bank={[newer, pinnedOld]} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f ')
  let list = screen.getByRole('listbox', { name: 'Bank matches' })
  expect(within(list).getAllByRole('option')[0]).toHaveTextContent('Pinned variance')
  await user.clear(box)
  await user.type(box, '/f var')
  list = screen.getByRole('listbox', { name: 'Bank matches' })
  expect(within(list).getAllByRole('option')[0]).toHaveTextContent('Pinned variance')
})

test('Esc closes the list without clearing the draft and the live region stays mounted', async () => {
  const user = userEvent.setup()
  const run = vi.fn()
  const submit = vi.fn()
  render(<Harness runCommand={run} submit={submit} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/rev')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent('command')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
  expect(screen.getByRole('status')).toBe(status)
  expect(status).toHaveTextContent(/^$/)
  expect(box).toHaveValue('/rev')
  expect(run).not.toHaveBeenCalled()
  expect(submit).not.toHaveBeenCalled()
  // A second Esc is not consumed by the closed list.
  await user.keyboard('{Escape}')
  expect(box).toHaveValue('/rev')
})

test('suggestions hide when focus leaves the textarea and return on focus', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/rev')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  fireEvent.blur(box)
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
  fireEvent.focus(box)
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
})

test('Tab never opens a bank match; Shift+Tab never selects a command', async () => {
  const user = userEvent.setup()
  const open = vi.fn()
  const run = vi.fn()
  render(<Harness bank={[variance]} openBankEntry={open} runCommand={run} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f variance')
  expect(screen.getByRole('listbox', { name: 'Bank matches' })).toBeVisible()
  await user.keyboard('{Tab}')
  expect(open).not.toHaveBeenCalled()
  expect(box).toHaveValue('/f variance')
  expect(box).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(open).toHaveBeenCalledTimes(1)
  expect(open).toHaveBeenCalledWith(variance, 'variance')

  await user.clear(box)
  await user.type(box, '/note')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  await user.tab({ shift: true })
  expect(run).not.toHaveBeenCalled()
  expect(box).toHaveValue('/note')
})

test('a newline in the draft hides suggestions', async () => {
  const user = userEvent.setup()
  render(<Harness bank={[variance]} />)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f variance')
  expect(screen.getByRole('listbox', { name: 'Bank matches' })).toBeVisible()
  await user.keyboard('{Shift>}{Enter}{/Shift}')
  expect(box).toHaveValue('/f variance\n')
  expect(screen.queryByRole('listbox', { name: 'Bank matches' })).toBeNull()
})

test('unavailable bank matches stay listed, disabled, with the reason', async () => {
  const user = userEvent.setup()
  const open = vi.fn()
  render(
    <Harness
      bank={[variance]}
      openBankEntry={open}
      bankUnavailable="Wait for the current reply to finish."
    />,
  )
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f variance')
  const option = screen.getByRole('option', { name: /Variance/ })
  expect(option).toHaveAttribute('aria-disabled', 'true')
  expect(within(option).getByText('Wait for the current reply to finish.')).toBeVisible()
  await user.keyboard('{Enter}')
  expect(open).not.toHaveBeenCalled()
  expect(box).toHaveValue('/f variance')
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
