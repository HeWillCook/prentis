import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { VisualCheckBench, parseVisualCheckContent } from '../src/ui/VisualCheck'
import { VisualLibraryLab } from '../src/ui/VisualLibraryLab'

// The save-card example inside the real visual check runner, so Reset example is the runner's.
function dialogLab() {
  const load = parseVisualCheckContent({
    version: 'test',
    title: 'Test',
    intro: 'Test run.',
    checks: [
      {
        id: 'save-rename',
        rev: 1,
        area: 'Saving',
        tag: 'new',
        title: 'Save a named card, then rename it in Saved',
        why: 'Keep a named copy.',
        when: 'After a useful card.',
        steps: ['Choose **Save Sampling notes**'],
        expect: ['The copy appears in Saved'],
        example: { kind: 'saving', mode: 'dialog' },
      },
    ],
  })
  return render(<VisualCheckBench load={load} onRate={vi.fn()} onDone={vi.fn()} onOpen={vi.fn()} />)
}

test('save-card example saves a named card into Saved, renames it inline and resets', async () => {
  const user = userEvent.setup()
  dialogLab()

  // A real named card is on the desk, with a short cue for what to do first.
  expect(screen.getByRole('heading', { name: 'Sampling notes' })).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    'Choose Save Sampling notes, name it, then find it in Saved.',
  )
  expect(within(screen.getByRole('region', { name: 'Saved' })).getByText(/Nothing saved yet/)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Save Sampling notes' }))
  const save = await screen.findByRole('dialog', { name: 'Save to Library' })
  const name = within(save).getByLabelText('Name')
  expect(name).toHaveValue('Sampling notes · reference sheet')
  await user.clear(name)
  await user.type(name, 'My sampling notes')
  await user.click(within(save).getByRole('button', { name: 'Save' }))

  expect(screen.queryByRole('dialog', { name: 'Save to Library' })).not.toBeInTheDocument()
  const saved = screen.getByRole('region', { name: 'Saved' })
  expect(within(saved).getByText('My sampling notes')).toBeVisible()
  // Naming the saved copy does not rename the card on the desk.
  expect(screen.getByRole('heading', { name: 'Sampling notes' })).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    'Saved “My sampling notes”. Rename it in Saved, or choose Reset example to start over.',
  )

  await user.click(within(saved).getByRole('button', { name: 'Rename My sampling notes' }))
  const rename = within(saved).getByLabelText('Rename My sampling notes')
  await user.clear(rename)
  await user.type(rename, 'Sampling notes · my copy{Enter}')
  expect(within(saved).getByText('Sampling notes · my copy')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    'Renamed to “Sampling notes · my copy”. Choose Reset example to start over.',
  )

  await user.click(screen.getByRole('button', { name: 'Reset example' }))
  expect(within(screen.getByRole('region', { name: 'Saved' })).getByText(/Nothing saved yet/)).toBeVisible()
  expect(screen.queryByText('Sampling notes · my copy')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Sampling notes' })).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    'Choose Save Sampling notes, name it, then find it in Saved.',
  )
})

test('Library Bank example expands the exact matching entry inline in SubjectLibrary', async () => {
  const user = userEvent.setup()
  render(<VisualLibraryLab lab={{ kind: 'library', mode: 'bank' }} />)

  const matches = await screen.findAllByRole('button', {
    name: 'Open Two-sided 100(1 - α)% CI on μ in Library',
  })
  expect(matches).toHaveLength(2)

  await user.click(matches[1]!)
  const revealed = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-working-ci"]')!
  const untouched = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-dup-ci"]')!
  expect(revealed.querySelector('button')).toHaveAttribute('aria-expanded', 'true')
  expect(within(revealed).getByText(/population standard deviation is unknown/)).toBeVisible()
  expect(untouched.querySelector('button')).toHaveAttribute('aria-expanded', 'false')

  // Opening on the desk from the expanded detail keeps the exact entry highlighted.
  await user.click(within(revealed).getByRole('button', { name: 'Open on desk' }))
  expect(screen.getByRole('button', { name: 'Back to Library' })).toBeVisible()
  const highlighted = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-working-ci"]')!
  expect(highlighted.querySelector('.bank-module-toggle')).toHaveAttribute('aria-expanded', 'true')

  await user.click(screen.getByRole('button', { name: 'Back to Library' }))
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible()
})

test('the Library example shows only the two matching formulas and no second task', () => {
  render(<VisualLibraryLab lab={{ kind: 'library', mode: 'bank' }} />)
  expect(screen.queryByRole('region', {name: 'Quick Open example'})).toBeNull()
  expect(screen.getAllByRole('button', {name: /in Library$/})).toHaveLength(2)
})

test('Quick Open example searches Bank titles, opens the exact entry inline and keeps ⌘O inside the lab', async () => {
  const user = userEvent.setup()
  const beatKeys = vi.fn()
  const beatHandler = (event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') beatKeys(event)
  }
  window.addEventListener('keydown', beatHandler)
  try {
    render(<VisualLibraryLab lab={{ kind: 'library', mode: 'quick-open' }} />)

    const quickOpen = () => within(screen.getByRole('region', { name: 'Quick Open example' })).getByRole('status')
    expect(quickOpen()).toHaveTextContent(/⌘O/)
    expect(screen.getByRole('button', { name: 'Quick Open' })).toBeVisible()

    await user.keyboard('{Meta>}o{/Meta}')
    const dialog = await screen.findByRole('dialog', { name: 'Open' })
    expect(beatKeys).not.toHaveBeenCalled()
    await user.type(within(dialog).getByRole('combobox'), 'Two-sided 100')
    const matches = within(dialog).getAllByRole('option', {
      name: /Two-sided 100\(1 - α\)% CI on μ/,
    })
    expect(matches).toHaveLength(2)

    // The second duplicate title is vc-dup-ci; opening it must not fall back to the first.
    await user.click(matches[1]!)
    expect(screen.queryByRole('dialog', { name: 'Open' })).not.toBeInTheDocument()
    const opened = await waitFor(() => {
      const node = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-dup-ci"]')
      expect(node).toBeTruthy()
      return node!
    })
    expect(opened.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'true')
    expect(opened).toHaveTextContent(/population standard deviation is known/)
    const other = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-working-ci"]')!
    expect(other.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'false')
    expect(quickOpen()).toHaveTextContent(
      /Opened “Two-sided 100\(1 - α\)% CI on μ” from Quick Open/,
    )
    expect(beatKeys).not.toHaveBeenCalled()

    // The visible button opens the same test, and a fresh selection replaces the inline entry.
    await user.click(screen.getByRole('button', { name: 'Back to Library' }))
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Quick Open' }))
    const again = await screen.findByRole('dialog', { name: 'Open' })
    await user.type(within(again).getByRole('combobox'), 'Residual')
    await user.click(within(again).getByRole('option', { name: /Residual/ }))
    const residual = await waitFor(() => {
      const node = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-def-residual"]')
      expect(node).toBeTruthy()
      return node!
    })
    expect(residual.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'true')
    expect(quickOpen()).toHaveTextContent(/Opened “Residual” from Quick Open/)

    // ⌘O still belongs to the active lab while the opened Bank entry is showing.
    await user.keyboard('{Meta>}o{/Meta}')
    expect(await screen.findByRole('dialog', { name: 'Open' })).toBeVisible()
    expect(beatKeys).not.toHaveBeenCalled()
  } finally {
    window.removeEventListener('keydown', beatHandler)
  }
})
