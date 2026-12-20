import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import { teacherModels, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { BankView, type BankActions } from '../src/ui/BankView'
import { StudyRoom } from '../src/ui/StudyRoom'

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'e1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    symbols: [{ symbol: 'MSE', meaning: 'mean squared error' }],
    appliesWhen: 'Simple linear regression',
    mistake: 'Used n - 1 for the degrees of freedom',
    source: { kind: 'upload', label: 'Lecture 6', uploadId: 'u1', page: 41 },
    status: 'confirmed',
    by: 'teacher',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function actions(entries: BankEntry[], over: Partial<BankActions> = {}): BankActions {
  return {
    entries,
    moduleExists: vi.fn(() => true),
    uploadExists: vi.fn(() => true),
    openUpload: vi.fn(),
    openModule: vi.fn(),
    confirm: vi.fn(() => undefined),
    edit: vi.fn(() => undefined),
    remove: vi.fn(() => undefined),
    undoToken: (entryId: string) => 'token-' + entryId,
    undo: vi.fn(() => undefined),
    drill: vi.fn(),
    finishDrill: vi.fn(),
    ...over,
  }
}

describe('the bank inside Artifacts', () => {
  test('groups entries by kind with their fact, symbols, when, mistake and status', () => {
    const entries = [
      entry(),
      entry({ id: 'e2', kind: 'constant', title: 'Boltzmann', body: 'k_B = 1.38\\times10^{-23}', status: 'unverified' }),
      entry({ id: 'e3', kind: 'table', title: 't-table', body: '| df | t |' }),
      entry({ id: 'e4', kind: 'definition', title: 'Power', body: 'The chance of rejecting a false null.' }),
      entry({ id: 'e5', kind: 'rule', title: 'Chain rule', body: 'd/dx f(g(x)) = f\'(g(x))g\'(x)' }),
    ]
    render(<BankView {...actions(entries)} />)
    for (const name of ['Formulas', 'Constants', 'Tables', 'Definitions', 'Rules']) {
      expect(screen.getByRole('region', { name })).toBeVisible()
    }
    const formula = screen.getByRole('region', { name: 'Formulas' })
    expect(within(formula).getByRole('article', { name: 'MSE' })).toBeVisible()
    expect(within(formula).getByText(/MSE = SSE/)).toBeVisible()
    expect(within(formula).getByText('mean squared error')).toBeVisible()
    expect(within(formula).getByText(/Simple linear regression/)).toBeVisible()
    expect(within(formula).getByText(/Used n - 1/)).toBeVisible()
    expect(within(formula).queryByText('Confirmed')).not.toBeInTheDocument()
    const constants = screen.getByRole('region', { name: 'Constants' })
    expect(within(constants).getByText('Suggested')).toBeVisible()
  })

  test('counts suggestions, shows warnings plainly and filters to suggestions', async () => {
    const user = userEvent.setup()
    const broken = entry({
      id: 'e2',
      title: 'Interaction F',
      body: 'F = MS_AB / (MS_E',
      status: 'unverified',
      source: { kind: 'learner', label: 'Typed it in' },
    })
    render(<BankView {...actions([entry(), broken])} />)
    expect(screen.getByText('1 suggestion to keep or remove')).toBeVisible()
    expect(
      screen.getByText('This does not parse as an equation or expression. Check its brackets, signs and operators.'),
    ).toBeVisible()
    expect(screen.getByText('Suggestions are not used to check your answers until you keep them.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Show them' }))
    expect(screen.getByRole('article', { name: 'Interaction F' })).toBeVisible()
    expect(screen.queryByRole('article', { name: 'MSE' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show all' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByRole('article', { name: 'MSE' })).toBeVisible()
  })

  test('shows at most 200 entries, newest first, and says how many it is holding back', () => {
    const entries = Array.from({ length: 2000 }, (_, index) =>
      entry({
        id: 'e' + index,
        title: 'Formula ' + index,
        body: 'x' + index + ' = ' + index,
        createdAt: index + 1,
        status: 'confirmed',
      }),
    )
    render(<BankView {...actions(entries)} />)
    const articles = screen.getAllByRole('article')
    expect(articles).toHaveLength(200)
    expect(within(articles[0]!).getByRole('heading', { name: 'Formula 1999' })).toBeVisible()
    expect(screen.queryByRole('article', { name: 'Formula 0' })).not.toBeInTheDocument()
    expect(screen.getByText('Showing 200 of 2000. Keep typing to narrow.')).toBeVisible()
  })

  test('moves focus to the inline Undo after Keep and Remove, and to the next entry after Save', async () => {
    const user = userEvent.setup()
    const pair = [
      entry({ status: 'unverified', createdAt: 2 }),
      entry({ id: 'e2', title: 'Integrating factor', body: 'mu(x) = 1', createdAt: 1 }),
    ]

    const confirmed = render(<BankView {...actions(pair)} />)
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus()
    expect(screen.getByText(/Kept/).textContent).toContain('Kept MSE')
    confirmed.unmount()

    const removed = render(<BankView {...actions(pair)} />)
    await user.click(within(screen.getByRole('article', { name: 'MSE' })).getByRole('button', { name: 'Remove' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus()
    expect(screen.getByText(/Removed/).textContent).toContain('Removed MSE')
    removed.unmount()

    const saved = render(<BankView {...actions(pair)} />)
    const saving = screen.getByRole('article', { name: 'MSE' })
    await user.click(within(saving).getByRole('button', { name: 'Edit' }))
    const title = within(saving).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'MSE, corrected')
    await user.click(within(saving).getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('heading', { name: 'Integrating factor' })).toHaveFocus()
    saved.unmount()

    render(<BankView {...actions([entry({ status: 'unverified' })])} />)
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus()
  })

  test('the queue button clears the search and kind so the count matches what is shown', async () => {
    const user = userEvent.setup()
    const entries = [
      entry(),
      entry({
        id: 'e2',
        kind: 'constant',
        title: 'Integrating factor',
        body: 'mu(x) = 1',
        symbols: undefined,
        status: 'unverified',
      }),
    ]
    render(<BankView {...actions(entries)} />)
    await user.type(screen.getByLabelText('Search the bank'), 'mse')
    await user.selectOptions(screen.getByLabelText('Filter by kind'), 'formula')
    expect(screen.getByRole('article', { name: 'MSE' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Show them' }))
    expect(screen.getByLabelText('Search the bank')).toHaveValue('')
    expect(screen.getByLabelText('Filter by kind')).toHaveValue('')
    expect(screen.getByRole('article', { name: 'Integrating factor' })).toBeVisible()
    expect(screen.queryByRole('article', { name: 'MSE' })).not.toBeInTheDocument()
  })

  test('confirms, edits and removes through the room and shows its refusals verbatim', async () => {
    const user = userEvent.setup()
    const on = actions([entry({ status: 'unverified' })], {
      confirm: vi.fn(() => 'That entry is already kept.'),
      edit: vi.fn(() => undefined),
      remove: vi.fn(() => 'That entry is no longer in the bank.'),
    })
    render(<BankView {...on} />)
    const article = screen.getByRole('article', { name: 'MSE' })
    await user.click(within(article).getByRole('button', { name: 'Keep' }))
    expect(on.confirm).toHaveBeenCalledWith('e1')
    expect(screen.getByRole('alert')).toHaveTextContent('That entry is already kept.')

    await user.click(within(article).getByRole('button', { name: 'Edit' }))
    const title = within(article).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'MSE, corrected')
    const symbols = within(article).getByLabelText(/Symbols, one per line/)
    await user.clear(symbols)
    await user.type(symbols, 'MSE: mean squared error')
    await user.click(within(article).getByRole('button', { name: 'Save' }))
    expect(on.edit).toHaveBeenCalledWith('e1', {
      kind: 'formula',
      title: 'MSE, corrected',
      body: 'MSE = SSE / (n - p)',
      symbols: [{ symbol: 'MSE', meaning: 'mean squared error' }],
      appliesWhen: 'Simple linear regression',
      mistake: 'Used n - 1 for the degrees of freedom',
      topic: null,
    })

    await user.click(within(article).getByRole('button', { name: 'Remove' }))
    expect(on.remove).toHaveBeenCalledWith('e1')
    expect(screen.getByRole('alert')).toHaveTextContent('That entry is no longer in the bank.')
  })

  test('searches the bank and filters by kind and by suggested', async () => {
    const user = userEvent.setup()
    const entries = [
      entry(),
      entry({
        id: 'e2',
        kind: 'constant',
        title: 'Integrating factor',
        body: 'mu(x) = e^{\\int P dx}',
        symbols: undefined,
        status: 'unverified',
      }),
    ]
    render(<BankView {...actions(entries)} />)
    const search = screen.getByLabelText('Search the bank')
    await user.type(search, 'mse')
    expect(screen.getByRole('article', { name: 'MSE' })).toBeVisible()
    expect(screen.queryByRole('article', { name: 'Integrating factor' })).not.toBeInTheDocument()
    await user.clear(search)
    await user.selectOptions(screen.getByLabelText('Filter by kind'), 'constant')
    expect(screen.getByRole('article', { name: 'Integrating factor' })).toBeVisible()
    expect(screen.queryByRole('article', { name: 'MSE' })).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Filter by kind'), '')
    await user.click(screen.getByRole('button', { name: 'Suggested' }))
    expect(screen.getByRole('article', { name: 'Integrating factor' })).toBeVisible()
    expect(screen.queryByRole('article', { name: 'MSE' })).not.toBeInTheDocument()
  })

  test('names every source and opens an upload page or a Beat that is still on the desk', async () => {
    const user = userEvent.setup()
    const on = actions(
      [
        entry(),
        entry({ id: 'e2', title: 'Integrating factor', source: { kind: 'beat', label: 'First-order ODEs', moduleId: 'm1' } }),
        entry({ id: 'e3', title: 'Old formula', source: { kind: 'beat', label: 'Closed Beat', moduleId: 'm2' } }),
        entry({ id: 'e4', title: 'My note', source: { kind: 'learner', label: 'Typed it in' } }),
        entry({ id: 'e5', title: 'Taught fact', source: { kind: 'teacher', label: 'Teacher' } }),
      ],
      { moduleExists: vi.fn((id: string) => id === 'm1') },
    )
    render(<BankView {...on} />)
    const upload = screen.getByRole('button', { name: 'From Lecture 6 · p.41, open' })
    expect(upload).toHaveTextContent('From Lecture 6 · p.41')
    await user.click(upload)
    expect(on.openUpload).toHaveBeenCalledWith('u1', 41)

    const beat = screen.getByRole('button', { name: 'From First-order ODEs · Beat, open' })
    expect(beat).toHaveTextContent('From First-order ODEs · Beat')
    await user.click(beat)
    expect(on.openModule).toHaveBeenCalledWith('m1')

    expect(screen.getByText('From Closed Beat · Beat (no longer on the desk)')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Closed Beat/ })).not.toBeInTheDocument()
    expect(screen.getByText('You')).toBeVisible()
    expect(screen.getByText('Teacher')).toBeVisible()
  })

  test('names a Beat with no module as plain text rather than a closed card', () => {
    render(<BankView {...actions([entry({ source: { kind: 'beat', label: 'Typed Beat' } })], { moduleExists: vi.fn(() => false) })} />)
    expect(screen.getByText('From Typed Beat · Beat')).toBeVisible()
    expect(screen.queryByText(/no longer on the desk/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Typed Beat/ })).not.toBeInTheDocument()
  })

  test('leaves a plain source chip when the upload was removed from the subject', () => {
    render(<BankView {...actions([entry()], { uploadExists: vi.fn(() => false) })} />)
    expect(screen.getByText('From Lecture 6 · p.41 (no longer in your files)')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Lecture 6/ })).not.toBeInTheDocument()
  })

  test('says what the bank is for when it is empty', () => {
    render(<BankView {...actions([])} />)
    expect(screen.getByRole('heading', { name: 'Nothing in your bank yet' })).toBeVisible()
    expect(screen.getByText(/Add a formula from a Beat with Add to bank/)).toBeVisible()
    expect(screen.queryByText(/waiting for you to confirm/)).not.toBeInTheDocument()
  })

  test('keeps the answer-key rule out of view when nothing is waiting', () => {
    render(<BankView {...actions([entry()])} />)
    expect(screen.queryByText('Suggestions are not used to check your answers until you keep them.')).not.toBeInTheDocument()
  })

  test('warns only on suggested entries and not on a kept one', () => {
    render(
      <BankView
        {...actions([
          entry({ status: 'confirmed', body: 'MSE = SSE / (n - p' }),
          entry({ id: 'e2', title: 'Interaction F', status: 'unverified', body: 'F = MS_AB / (MS_E' }),
        ])}
      />,
    )
    expect(screen.getAllByText(/does not parse as an equation/)).toHaveLength(1)
  })

  test('bounds the symbols field to 24 lines and a 160 character meaning', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const symbols = screen.getByLabelText(/Symbols, one per line/)
    expect(symbols).toHaveAttribute('maxLength')
    await user.clear(symbols)
    await user.type(symbols, Array.from({ length: 25 }, (_, index) => 's' + index + ': meaning ' + index).join('\n'))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(on.edit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Keep symbols to 24 lines at most, one symbol a line.')

    await user.clear(symbols)
    await user.type(symbols, 'μ(x): ' + 'x'.repeat(161))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(on.edit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('A meaning is too long (160 characters at most).')
  })

  test('reads a symbol and its meaning from the earliest marker on the line', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const symbols = screen.getByLabelText(/Symbols, one per line/)
    await user.clear(symbols)
    await user.type(symbols, 'a = b — c')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(on.edit).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ symbols: [{ symbol: 'a', meaning: 'b — c' }] }),
    )
  })

  test('an edit form no longer warns that saving returns a kept entry to a suggestion', async () => {
    const user = userEvent.setup()
    render(<BankView {...actions([entry({ status: 'confirmed' })])} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.queryByText(/returns it to Not yet confirmed/)).not.toBeInTheDocument()
  })

  test('edits the kind of an entry through the form', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.selectOptions(screen.getByLabelText('Kind'), 'definition')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(on.edit).toHaveBeenCalledWith('e1', expect.objectContaining({ kind: 'definition' }))
  })

  test('an unchanged Save writes nothing and says so', async () => {
    const user = userEvent.setup()
    const on = actions([entry({ status: 'confirmed' })])
    render(<BankView {...on} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(on.edit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing changed.')
  })
})

// The room owns the bank: it applies each change, keeps one History chip with Undo and
// announces it. These tests drive the real Artifacts section the learner reaches.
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
  return { saved, teacher }
}

async function openBank(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }))
  await user.click(screen.getByRole('button', { name: 'Manage entries' }))
  // The bank is its own lazy chunk, so the section arrives a tick after the tab is pressed.
  // In the Library the bank follows the Library search, so it has no box of its own.
  await screen.findByRole('combobox', { name: 'Filter by kind' })
}

test('the Artifacts Bank keeps a suggestion, announces it and keeps an Undo in History', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('s1', 'Differential equations'),
    bank: [entry({ status: 'unverified' })],
  }
  const { saved, teacher } = room(data)
  await openBank(user)
  expect(screen.getByText('1 suggestion to keep or remove')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank?.[0]?.status).toBe('confirmed'))
  expect(screen.getByText('Bank entry kept. Undo is in History.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank?.[0]?.status).toBe('unverified'))
  expect(teacher).not.toHaveBeenCalled()
})

test('editing a kept entry in place keeps it confirmed', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('s1', 'Differential equations'),
    bank: [entry({ status: 'confirmed' })],
  }
  const { saved, teacher } = room(data)
  await openBank(user)
  const article = screen.getByRole('article', { name: 'MSE' })
  await user.click(within(article).getByRole('button', { name: 'Edit' }))
  const title = within(article).getByLabelText('Title')
  await user.clear(title)
  await user.type(title, 'MSE, corrected')
  await user.click(within(article).getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(saved.mock.calls.at(-1)?.[0].bank?.[0]).toMatchObject({ title: 'MSE, corrected', status: 'confirmed' }),
  )
  expect(within(screen.getByRole('article', { name: 'MSE, corrected' })).queryByText('Suggested')).not.toBeInTheDocument()
  expect(screen.getByText('Bank entry edited. Undo is in History.')).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})

test('an upload source chip opens that upload at its page in the room', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('s1', 'Differential equations'),
    sources: [{ id: 'u1', name: 'Lecture 6.pdf', disk: { path: 'Uploads/Lecture 6.pdf', size: 10, stamp: '1' } }],
    bank: [entry()],
  }
  const { saved, teacher } = room(data)
  await openBank(user)
  await user.click(screen.getByRole('button', { name: 'From Lecture 6 · p.41, open' }))
  await waitFor(() => {
    const document = saved.mock.calls.at(-1)?.[0].workspace?.modules.find((module) => module.kind === 'document')
    expect(document).toMatchObject({ sourceId: 'u1', page: 41 })
  })
  expect(teacher).not.toHaveBeenCalled()
})

test('removing an entry through the bank saves the smaller bank and offers Undo', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('s1', 'Differential equations'),
    bank: [entry({ status: 'confirmed' })],
  }
  const { saved, teacher } = room(data)
  await openBank(user)
  await user.click(screen.getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank).toBeUndefined())
  expect(screen.getByText('Bank entry removed. Undo is in History.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank).toHaveLength(1))
  expect(teacher).not.toHaveBeenCalled()
})

test('undoing a confirm after the entry changed refuses and leaves the bank alone', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('s1', 'Differential equations'),
    bank: [entry({ status: 'unverified' })],
  }
  const { saved, teacher } = room(data)
  await openBank(user)
  const article = screen.getByRole('article', { name: 'MSE' })
  await user.click(within(article).getByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank?.[0]?.status).toBe('confirmed'))
  await user.click(within(article).getByRole('button', { name: 'Edit' }))
  const title = within(article).getByLabelText('Title')
  await user.clear(title)
  await user.type(title, 'MSE, corrected')
  await user.click(within(article).getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(saved.mock.calls.at(-1)?.[0].bank?.[0]).toMatchObject({ title: 'MSE, corrected', status: 'confirmed' }),
  )
  const writes = saved.mock.calls.length
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  const undos = await screen.findAllByRole('button', { name: 'Undo' })
  await user.click(undos[0]!)
  const reasons = await screen.findAllByText('That bank entry changed since, so this can no longer be undone.')
  expect(reasons.some((node) => node.classList.contains('saved-chip-reason') && node.getAttribute('role') === 'alert')).toBe(
    true,
  )
  expect(reasons.find((node) => node.classList.contains('saved-chip-reason'))).toBeVisible()
  expect(saved.mock.calls.length).toBe(writes)
  expect(saved.mock.calls.at(-1)?.[0].bank?.[0]).toMatchObject({ title: 'MSE, corrected' })
  expect(teacher).not.toHaveBeenCalled()
})

test('removing in the Artifacts Bank replaces the row with Removed … Undo and calls the existing undo', async () => {
  const user = userEvent.setup()
  const undo = vi.fn(() => undefined)
  const undoToken = vi.fn((entryId: string) => 'token-' + entryId)
  render(<BankView {...actions([entry()], { undo, undoToken })} />)
  await user.click(within(screen.getByRole('article', { name: 'MSE' })).getByRole('button', { name: 'Remove' }))
  expect(screen.queryByRole('article', { name: 'MSE' })).not.toBeInTheDocument()
  const notice = screen.getByText(/Removed/).closest('article')!
  expect(notice.textContent).toContain('Removed MSE')
  const button = screen.getByRole('button', { name: 'Undo' })
  expect(button).toHaveFocus()
  await user.click(button)
  expect(undo).toHaveBeenCalledWith('token-e1')
  expect(screen.getByRole('article', { name: 'MSE' })).toBeVisible()
})

test('a suggestion cannot be pinned, and a missing pin or Undo callback hides the control', async () => {
  const user = userEvent.setup()
  const suggestion = entry({ status: 'unverified' })
  const absent = actions([suggestion], { pin: undefined, undo: undefined, undoToken: undefined })
  render(<BankView {...absent} />)
  expect(screen.queryByRole('button', { name: 'Pin' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Remove' }))
  expect(absent.remove).toHaveBeenCalledWith('e1')
  // No undo callback means no row can promise one.
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('a kept entry can be pinned, while a suggestion offers no Pin at all', () => {
  render(
    <BankView
      {...actions(
        [
          entry({ id: 'kept', title: 'Kept', status: 'confirmed' }),
          entry({ id: 'suggested', title: 'Suggested', status: 'unverified' }),
        ],
        { pin: vi.fn(() => undefined) },
      )}
    />,
  )
  expect(within(screen.getByRole('article', { name: 'Kept' })).getByRole('button', { name: 'Pin' })).toBeVisible()
  expect(
    within(screen.getByRole('article', { name: 'Suggested' })).queryByRole('button', { name: 'Pin' }),
  ).not.toBeInTheDocument()
})

test('the Artifacts Bank symbols are term-over-definition cards without an em dash', () => {
  render(<BankView {...actions([entry()])} />)
  const symbols = screen.getByRole('region', { name: 'Formulas' }).querySelector('.bank-symbols')!
  expect(symbols.textContent).not.toContain('—')
  expect(symbols.querySelector('.symbol-term')?.textContent).toContain('MSE')
  expect(symbols.querySelector('.symbol-meaning')?.textContent).toContain('mean squared error')
  expect(symbols.querySelector('.symbol-card')?.className).toContain('pigment-mint')
  expect(symbols.textContent).toMatch(/MSE\s*:\s*mean squared error/)
})

describe('a simpler bank', () => {
  test('the learner’s own line is “My note”, and pinned entries sit under Pinned', () => {
    render(<BankView {...actions([entry({ pinned: true }), entry({ id: 'e2', title: 'SSE', body: 'SSE = Σ e²', mistake: undefined })], { pin: vi.fn(() => undefined) })} />)
    expect(screen.getByText('My note')).toBeVisible()
    expect(screen.queryByText('Mistake I made')).toBeNull()
    const pinned = screen.getByRole('region', { name: 'Pinned' })
    expect(within(pinned).getByRole('heading', { name: 'MSE' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Working set' })).toBeNull()
  })

  test('the edit form keeps symbols and “applies when” behind More unless the entry has them', async () => {
    const user = userEvent.setup()
    const bare = entry({ id: 'bare', title: 'SSE', body: 'SSE = Σ e²', symbols: undefined, appliesWhen: undefined, mistake: undefined, createdAt: 5 })
    render(<BankView {...actions([bare, entry()])} />)
    const [first] = screen.getAllByRole('button', { name: 'Edit' })
    await user.click(first!)
    const more = screen.getByText('More: symbols and when it applies').closest('details')!
    expect(more.open).toBe(false)
    expect(screen.getByLabelText('My note')).toBeVisible()
    expect(screen.getByLabelText('Topic')).toBeVisible()
    // Typing into the open More section never closes it.
    await user.click(screen.getByText('More: symbols and when it applies'))
    await user.type(screen.getByLabelText('Applies when'), 'x')
    await user.clear(screen.getByLabelText('Applies when'))
    expect(more.open).toBe(true)
  })

  test('given the Library’s search, the bank shows no box of its own and follows it', () => {
    const view = render(<BankView {...actions([entry(), entry({ id: 'e2', title: 'Chain rule', kind: 'rule', body: 'dy/dx = dy/du · du/dx', symbols: undefined })])} query="chain" />)
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Chain rule' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'MSE' })).toBeNull()
    view.rerender(<BankView {...actions([entry()])} query="" />)
    expect(screen.getByRole('heading', { name: 'MSE' })).toBeVisible()
  })

  test('with the Library’s search, Clear filters clears that search', async () => {
    const user = userEvent.setup()
    const onQuery = vi.fn()
    render(<BankView {...actions([entry()])} query="nothing like this" onQuery={onQuery} />)
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onQuery).toHaveBeenCalledWith('')
  })
})
