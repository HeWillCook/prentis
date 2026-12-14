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
    by: 'learner',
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
    expect(within(formula).getByText('Confirmed')).toBeVisible()
    const constants = screen.getByRole('region', { name: 'Constants' })
    expect(within(constants).getByText('Not yet confirmed')).toBeVisible()
  })

  test('counts the verify queue, shows warnings plainly and filters to unconfirmed entries', async () => {
    const user = userEvent.setup()
    const broken = entry({
      id: 'e2',
      title: 'Interaction F',
      body: 'F = MS_AB / (MS_E',
      status: 'unverified',
      source: { kind: 'learner', label: 'Typed it in' },
    })
    render(<BankView {...actions([entry(), broken])} />)
    expect(screen.getByText('1 entry waiting for you to confirm')).toBeVisible()
    expect(
      screen.getByText('This does not parse as an equation or expression. Check its brackets, signs and operators.'),
    ).toBeVisible()
    expect(screen.getByText('Unconfirmed entries are never used to check your answers.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Show them' }))
    expect(screen.getByRole('article', { name: 'Interaction F' })).toBeVisible()
    expect(screen.queryByRole('article', { name: 'MSE' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Showing them' })).toBeDisabled()
  })

  test('confirms, edits and removes through the room and shows its refusals verbatim', async () => {
    const user = userEvent.setup()
    const on = actions([entry({ status: 'unverified' })], {
      confirm: vi.fn(() => 'That entry is already confirmed.'),
      edit: vi.fn(() => undefined),
      remove: vi.fn(() => 'That entry is no longer in the bank.'),
    })
    render(<BankView {...on} />)
    const article = screen.getByRole('article', { name: 'MSE' })
    await user.click(within(article).getByRole('button', { name: 'Confirm' }))
    expect(on.confirm).toHaveBeenCalledWith('e1')
    expect(screen.getByRole('alert')).toHaveTextContent('That entry is already confirmed.')

    await user.click(within(article).getByRole('button', { name: 'Edit' }))
    const title = within(article).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'MSE, corrected')
    const symbols = within(article).getByLabelText(/Symbols, one per line/)
    await user.clear(symbols)
    await user.type(symbols, 'MSE: mean squared error')
    await user.click(within(article).getByRole('button', { name: 'Save' }))
    expect(on.edit).toHaveBeenCalledWith('e1', {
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

  test('searches the bank and filters by kind and by unconfirmed', async () => {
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
    await user.click(screen.getByRole('button', { name: 'Not yet confirmed' }))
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
    const upload = screen.getByRole('button', { name: 'Open Lecture 6 at page 41' })
    expect(upload).toHaveTextContent('From Lecture 6 · p.41')
    await user.click(upload)
    expect(on.openUpload).toHaveBeenCalledWith('u1', 41)

    const beat = screen.getByRole('button', { name: 'Open the Beat First-order ODEs' })
    expect(beat).toHaveTextContent('From First-order ODEs · Beat')
    await user.click(beat)
    expect(on.openModule).toHaveBeenCalledWith('m1')

    expect(screen.getByText('From Closed Beat · Beat (no longer on the desk)')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Closed Beat/ })).not.toBeInTheDocument()
    expect(screen.getByText('You')).toBeVisible()
    expect(screen.getByText('Teacher')).toBeVisible()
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
  await user.click(screen.getByRole('button', { name: 'Artifacts' }))
  await user.click(screen.getByRole('button', { name: /^Bank/ }))
}

test('the Artifacts Bank confirms an entry, announces it and keeps an Undo in History', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('s1', 'Differential equations'),
    bank: [entry({ status: 'unverified' })],
  }
  const { saved, teacher } = room(data)
  await openBank(user)
  expect(screen.getByText('1 entry waiting for you to confirm')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank?.[0]?.status).toBe('confirmed'))
  expect(screen.getByText('Bank entry confirmed. Undo is in History.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].bank?.[0]?.status).toBe('unverified'))
  expect(teacher).not.toHaveBeenCalled()
})

test('editing a confirmed entry in place returns it to Not yet confirmed', async () => {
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
    expect(saved.mock.calls.at(-1)?.[0].bank?.[0]).toMatchObject({ title: 'MSE, corrected', status: 'unverified' }),
  )
  expect(within(screen.getByRole('article', { name: 'MSE, corrected' })).getByText('Not yet confirmed')).toBeVisible()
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
  await user.click(screen.getByRole('button', { name: 'Open Lecture 6 at page 41' }))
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
