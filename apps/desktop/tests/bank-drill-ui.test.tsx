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
    symbols: [{ symbol: 'n', meaning: 'sample size' }],
    appliesWhen: 'Simple linear regression',
    source: { kind: 'learner', label: 'Typed it in' },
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
    drill: vi.fn(),
    finishDrill: vi.fn(),
    ...over,
  }
}

async function openDrill(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /^Drill/ }))
  expect(await screen.findByRole('region', { name: 'Bank drill' })).toBeVisible()
}

describe('the bank recall drill', () => {
  test('offers a Drill button with the kept count and disables it when there is nothing to drill', () => {
    const { unmount } = render(
      <BankView
        {...actions([
          entry(),
          entry({ id: 'e2', kind: 'definition', title: 'Power', body: 'The chance of rejecting a false null.' }),
          entry({ id: 'e3', status: 'unverified' }),
          entry({ id: 'e4', kind: 'table', title: 't-table', body: '| df | t |' }),
        ])}
      />,
    )
    expect(screen.getByRole('button', { name: 'Drill 2' })).toBeEnabled()
    unmount()
    render(<BankView {...actions([entry({ status: 'unverified' })])} />)
    const empty = screen.getByRole('button', { name: 'Drill 0' })
    expect(empty).toBeDisabled()
    // A disabled button still has to say why, to a reader and to assistive technology.
    expect(empty).toHaveAttribute('title', 'Keep an entry to drill it.')
    expect(empty).toHaveAttribute('aria-describedby', 'bank-drill-hint')
    expect(screen.getByText('Keep an entry to drill it.')).toHaveAttribute('id', 'bank-drill-hint')
  })

  test('the progress line is announced as items change', async () => {
    const user = userEvent.setup()
    const on = actions([
      entry(),
      entry({ id: 'e2', kind: 'definition', title: 'Power', body: 'The chance of rejecting a false null.' }),
    ])
    render(<BankView {...on} />)
    await openDrill(user)
    expect(screen.getByRole('status')).toHaveTextContent('Item 1 of 2')
  })

  test('hides the body until Check, accepts the right-hand side, and Enter takes the next item', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await openDrill(user)
    expect(screen.getByRole('heading', { name: 'MSE' })).toBeVisible()
    expect(screen.getByText(/Simple linear regression/)).toBeVisible()
    expect(screen.queryByText('MSE = SSE / (n - p)')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Your answer'), 'SSE / (n - p)')
    await user.keyboard('{Enter}')
    expect(screen.getByText('Correct')).toBeVisible()
    expect(screen.getByText('MSE = SSE / (n - p)')).toBeVisible()
    expect(screen.getByText('Same formula, written differently.')).toBeVisible()
    expect(on.drill).toHaveBeenCalledWith('e1', 'correct')

    await user.keyboard('{Enter}')
    expect(screen.getByText('1 of 1 right.')).toBeVisible()
    expect(on.finishDrill).toHaveBeenCalledWith(1)
  })

  test('shows the stored entry after a miss and says what the checker did notice', async () => {
    const user = userEvent.setup()
    const on = actions([entry({ body: '(x + 1)^2' })])
    render(<BankView {...on} />)
    await openDrill(user)
    await user.type(screen.getByLabelText('Your answer'), '(x + 1)^3')
    await user.keyboard('{Enter}')
    expect(screen.getByText('Not this time')).toBeVisible()
    expect(screen.getByText('(x + 1)^2')).toBeVisible()
    expect(on.drill).toHaveBeenCalledWith('e1', 'wrong')
  })

  test('Show it reveals the entry and records the item as missed', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await openDrill(user)
    await user.click(screen.getByRole('button', { name: 'Show it' }))
    expect(screen.getByText('MSE = SSE / (n - p)')).toBeVisible()
    // The learner marked themselves, so the outcome is the self-marked one.
    expect(on.drill).toHaveBeenCalledWith('e1', 'self-wrong')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('0 of 1 right. The 1 you missed comes first next time.')).toBeVisible()
  })

  test('a definition is checked locally, then marked by the learner', async () => {
    const user = userEvent.setup()
    const on = actions([entry({ kind: 'definition', title: 'Power', body: 'The chance of rejecting a false null.' })])
    render(<BankView {...on} />)
    await openDrill(user)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Did you have it?')).toBeVisible()
    expect(screen.getByText('The chance of rejecting a false null.')).toBeVisible()
    expect(on.drill).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'I had it' }))
    expect(on.drill).toHaveBeenCalledWith('e1', 'self-correct')
    expect(screen.getByText('1 of 1 right.')).toBeVisible()
  })

  test('Escape ends the session, returns to the bank, and puts focus back on Drill', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await openDrill(user)
    await user.type(screen.getByLabelText('Your answer'), 'SSE / (n - p)')
    await user.keyboard('{Enter}')
    await user.keyboard('{Escape}')
    expect(screen.getByText('1 of 1 right.')).toBeVisible()
    expect(on.finishDrill).toHaveBeenCalledWith(1)
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByLabelText('Search the bank')).toBeVisible()
    // The drill was a detour from the bank: closing it must not drop focus at the top.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Drill 1' })).toHaveFocus())
  })

  test('Enter in the Symbols dialog inserts a symbol and never checks the stale answer', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await openDrill(user)
    const field = screen.getByLabelText('Your answer')
    await user.type(field, 'SSE')
    await user.click(screen.getByRole('button', { name: 'Symbols' }))
    const dialog = await screen.findByRole('dialog', { name: 'Symbols and templates' })
    await user.type(within(dialog).getByLabelText('Search symbols'), '{Enter}')
    // Enter belonged to the symbol list, so the drill did not settle the stale "SSE".
    expect(on.drill).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Item 1 of 1')
    expect(field).not.toHaveValue('SSE')
  })

  test('Escape in the Symbols dialog closes only it and keeps the typed answer', async () => {
    const user = userEvent.setup()
    const on = actions([entry()])
    render(<BankView {...on} />)
    await openDrill(user)
    const field = screen.getByLabelText('Your answer')
    await user.type(field, 'SSE')
    await user.click(screen.getByRole('button', { name: 'Symbols' }))
    await screen.findByRole('dialog', { name: 'Symbols and templates' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Symbols and templates' })).not.toBeInTheDocument())
    expect(screen.getByRole('region', { name: 'Bank drill' })).toBeVisible()
    expect(field).toHaveValue('SSE')
    expect(on.drill).not.toHaveBeenCalled()
    expect(on.finishDrill).not.toHaveBeenCalled()
  })

  // A focused button owns its Enter. Without that, the key reached both the button and the
  // drill's own Enter handler and skipped an item.
  test('Enter on a focused button does not also advance the drill', async () => {
    const user = userEvent.setup()
    const on = actions([
      entry({ id: 'e1', title: 'MSE' }),
      entry({ id: 'e2', title: 'MSE again' }),
    ])
    render(<BankView {...on} />)
    await openDrill(user)
    await user.type(screen.getByLabelText('Your answer'), 'SSE / (n - p)')
    await user.keyboard('{Enter}')
    screen.getByRole('button', { name: 'Next' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('Item 2 of 2')
    expect(screen.queryByText(/of 2 right\./)).not.toBeInTheDocument()
  })
})

// The room owns the write: a drill records an order hint and announces one chip with no
// Undo. It is not evidence, it never touches the teacher and it never moves the path.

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
  // In the Library it follows the Library search, so it has no search box of its own.
  await screen.findByRole('combobox', { name: 'Filter by kind' })
  expect(screen.getAllByRole('searchbox')).toHaveLength(1)
}

test('a drilled entry is written through the room, announced once, and leaves evidence and levels alone', async () => {
  const user = userEvent.setup()
  const initial = { ...newSubject('s1', 'Differential equations'), bank: [entry()] }
  const { saved, teacher } = room(initial)
  await openBank(user)
  await openDrill(user)
  await user.type(screen.getByLabelText('Your answer'), 'SSE / (n - p)')
  await user.keyboard('{Enter}')
  await waitFor(() =>
    expect(saved.mock.calls.at(-1)?.[0].bank?.[0]?.drill).toEqual({
      at: expect.any(Number),
      outcome: 'correct',
      step: 1,
    }),
  )
  await user.keyboard('{Escape}')
  expect(screen.getByText('Drilled 1 entry')).toBeVisible()
  const written = saved.mock.calls.at(-1)![0]
  expect(written.evidence).toBe(initial.evidence)
  expect(written.journey).toBe(initial.journey)
  expect(written.bank?.[0]?.status).toBe('confirmed')
  expect(teacher).not.toHaveBeenCalled()
})
