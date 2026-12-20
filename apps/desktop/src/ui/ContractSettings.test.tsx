import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { newSubject, updateContract } from '../app'
import { sittingRun, type ClassContract, type Subject } from '../contracts'
import type { ContractSaveOutcome } from './ContractSettings'
import { SubjectSettings } from './SubjectSettings'

function subject(contract?: ClassContract): Subject {
  const base = newSubject('s1', 'Physics')
  return contract ? { ...base, contract } : base
}

function panel(
  contract?: ClassContract,
  saveContract: (edit: Omit<ClassContract, 'updatedAt'>) => ContractSaveOutcome = vi.fn(() => ({ changed: true })),
) {
  render(<SubjectSettings data={subject(contract)} save={vi.fn()} saveContract={saveContract} close={vi.fn()} />)
  return saveContract
}

function capConstants() {
  return Array.from({ length: 24 }, (_, i) => ({ name: 'c' + i, value: '1' }))
}

test('an empty class contract shows the guiding sentence and keeps the optional groups folded', async () => {
  const user = userEvent.setup()
  panel()
  expect(screen.getByRole('heading', { name: 'Class contract' })).toBeVisible()
  expect(
    screen.getByText('How this class wants work written. The teacher follows it; nothing here changes your progress.'),
  ).toBeVisible()
  expect(screen.getByText('Nothing saved yet.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save contract' })).toBeDisabled()
  for (const name of ['Essay', 'Exam', 'Avoid']) {
    const details = screen.getByText(name).closest('details') as HTMLDetailsElement
    expect(details.open).toBe(false)
  }
  // Pressing a summary opens its group, so folded on first render really means folded.
  const essay = screen.getByText('Essay').closest('details') as HTMLDetailsElement
  await user.click(screen.getByText('Essay'))
  expect(essay.open).toBe(true)
  expect(screen.getByLabelText('Essay frame')).toBeVisible()
  for (const name of ['Notation', 'Constants', 'Rounding', 'Methods']) {
    expect(screen.getByText(name)).toBeVisible()
  }
})

test('saved conventions are shown, so the panel opens on the current contract', () => {
  panel({ constants: [{ name: 'g', value: '9.8', unit: 'm/s²' }], rounding: { sigFigs: 3 } })
  expect(screen.getByText('g = 9.8 m/s²; 3 significant figures')).toBeVisible()
  expect(screen.getByLabelText('Constant')).toHaveValue('g')
  expect(screen.getByLabelText('Significant figures')).toHaveValue(3)
  expect(screen.getByRole('button', { name: 'Save contract' })).toBeDisabled()
})

test('adding a constant saves only the changed convention and announces it', async () => {
  const user = userEvent.setup()
  const save = panel()
  await user.click(screen.getByRole('button', { name: 'Add constant' }))
  await user.type(screen.getByLabelText('Constant'), 'g')
  await user.type(screen.getByLabelText('Value'), '9.8')
  await user.type(screen.getByLabelText('Unit'), 'm/s²')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalledWith({ constants: [{ name: 'g', value: '9.8', unit: 'm/s²' }] })
  expect(screen.getByRole('status')).toHaveTextContent('Class contract saved. Undo is in History.')
})

test('removing a saved row takes it out of the saved contract', async () => {
  const user = userEvent.setup()
  const save = panel({ constants: [{ name: 'g', value: '9.8' }] })
  await user.click(screen.getByRole('button', { name: 'Remove constant g' }))
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalledWith({})
})

test('a partly filled constant is flagged inline and is not saved', async () => {
  const user = userEvent.setup()
  const save = panel()
  await user.click(screen.getByRole('button', { name: 'Add constant' }))
  await user.type(screen.getByLabelText('Value'), '9.8')
  expect(screen.getByText('Give this constant a name.')).toBeVisible()
  expect(screen.getByLabelText('Constant')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: 'Save contract' })).toBeDisabled()
  expect(save).not.toHaveBeenCalled()
})

test('the Add buttons stop at the schema limit and say why', () => {
  panel({ constants: capConstants() })
  expect(screen.getByRole('button', { name: 'Add constant' })).toBeDisabled()
  expect(screen.getByText('At 24 of 24. Remove one to add another.')).toBeVisible()
})

test('Save stays disabled until the form differs from what is saved', async () => {
  const user = userEvent.setup()
  panel({ rounding: { decimals: 2 } })
  const save = screen.getByRole('button', { name: 'Save contract' })
  expect(save).toBeDisabled()
  await user.clear(screen.getByLabelText('Decimal places'))
  expect(save).toBeEnabled()
  await user.type(screen.getByLabelText('Decimal places'), '2')
  expect(save).toBeDisabled()
})

test('a refusal is shown word for word instead of claiming a save', async () => {
  const user = userEvent.setup()
  const refusal = 'That class contract is full. Remove a convention before adding another.'
  panel(undefined, vi.fn(() => ({ refusal, changed: false })))
  await user.click(screen.getByRole('button', { name: 'Add method' }))
  await user.type(screen.getByLabelText('Method'), 'Energy first')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(screen.getByRole('status')).toHaveTextContent(refusal)
  expect(screen.getByRole('status')).not.toHaveTextContent('saved')
})

test('an optional group opens when its summary is pressed', async () => {
  const user = userEvent.setup()
  panel()
  await user.click(screen.getByText('Essay'))
  expect(screen.getByLabelText('Essay frame')).toBeVisible()
  await user.type(screen.getByLabelText('Essay frame'), 'IRAC')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(screen.getByRole('status')).toHaveTextContent('Class contract saved. Undo is in History.')
})

test('the calculator is allowed, not allowed or not set, and a saved “not allowed” survives an edit', async () => {
  const user = userEvent.setup()
  const save = panel({ exam: { calculator: false, sheet: 'one side' } })
  await user.click(screen.getByText('Exam'))
  expect(screen.getByRole('radio', { name: 'Not allowed' })).toBeChecked()
  expect(screen.getByRole('radio', { name: 'Allowed' })).not.toBeChecked()
  expect(screen.getByRole('radio', { name: 'Not set' })).not.toBeChecked()
  await user.type(screen.getByLabelText('Exam sheet'), ', handwritten')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  // The unrelated edit keeps the false, rather than erasing it as an unticked box did.
  expect(save).toHaveBeenCalledWith({ exam: { sheet: 'one side, handwritten', calculator: false } })
  expect(screen.getByText(/no calculator/)).toBeVisible()
})

test('choosing Not allowed saves calculator: false instead of an absent field', async () => {
  const user = userEvent.setup()
  const save = panel()
  await user.click(screen.getByText('Exam'))
  expect(screen.getByRole('radio', { name: 'Not set' })).toBeChecked()
  await user.click(screen.getByRole('radio', { name: 'Not allowed' }))
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalledWith({ exam: { calculator: false } })
})

test('the exam date is an optional field that saves with the exam group', async () => {
  const user = userEvent.setup()
  const save = panel({ exam: { date: '2026-12-21' } })
  await user.click(screen.getByText('Exam'))
  expect(screen.getByLabelText('Exam date')).toHaveValue('2026-12-21')
  await user.clear(screen.getByLabelText('Exam date'))
  await user.type(screen.getByLabelText('Exam date'), '2026-12-20')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalledWith({ exam: { date: '2026-12-20' } })
})

test('the exam date can be chosen from the calendar and saved with the exam group', async () => {
  const user = userEvent.setup()
  const save = panel({ exam: { date: '2026-12-21' } })
  await user.click(screen.getByText('Exam'))
  await user.click(screen.getByRole('button', { name: 'Open calendar' }))
  await user.click(screen.getByRole('button', { name: '20 December 2026' }))
  expect(screen.getByLabelText('Exam date')).toHaveValue('2026-12-20')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalledWith({ exam: { date: '2026-12-20' } })
})

test('clearing the picked exam date removes it from the saved contract', async () => {
  const user = userEvent.setup()
  const save = panel({ exam: { date: '2026-12-21' } })
  await user.click(screen.getByText('Exam'))
  await user.click(screen.getByRole('button', { name: 'Clear exam date' }))
  expect(screen.getByLabelText('Exam date')).toHaveValue('')
  expect(screen.queryByRole('button', { name: 'Clear exam date' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalledWith({})
})

test('a contract with nothing the teacher can receive says so, not “Nothing saved yet”', () => {
  panel({})
  expect(screen.getByText('Nothing of this contract fits what the teacher receives.')).toBeVisible()
  expect(screen.queryByText('Nothing saved yet.')).not.toBeInTheDocument()
})

test('the disclosure names what was left out to fit', () => {
  panel({
    constants: Array.from({ length: 24 }, (_, i) => ({
      name: ('c' + i).padEnd(10, 'x'),
      value: '1234567890',
      unit: 'm/s²',
    })),
    avoid: Array.from({ length: 12 }, (_, i) => 'avoid '.repeat(9) + i),
  })
  expect(screen.getByText(/Left out to fit: avoid\./)).toBeVisible()
  expect(screen.queryByText(/some of it was left out to fit/)).not.toBeInTheDocument()
})

test('a duplicate constant name is flagged inline and blocks Save', async () => {
  const user = userEvent.setup()
  panel({ constants: [{ name: 'g', value: '9.8' }] })
  await user.click(screen.getByRole('button', { name: 'Add constant' }))
  const names = screen.getAllByLabelText('Constant')
  const values = screen.getAllByLabelText('Value')
  await user.type(names[1]!, 'G')
  await user.type(values[1]!, '9.81')
  expect(screen.getAllByText('This name is used more than once.')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Save contract' })).toBeDisabled()
})

test('duplicate notation is flagged inline and blocks Save', async () => {
  const user = userEvent.setup()
  panel({ notation: [{ ours: 'μ(x)', means: 'chemical potential' }] })
  await user.click(screen.getByRole('button', { name: 'Add notation' }))
  const symbols = screen.getAllByLabelText('Notation')
  const meanings = screen.getAllByLabelText('Means')
  await user.type(symbols[1]!, 'μ(X)')
  await user.type(meanings[1]!, 'chemical potential')
  expect(screen.getAllByText('This notation is used more than once.')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Save contract' })).toBeDisabled()
})

test('each repeated row says which one it is for a screen reader', () => {
  panel({ constants: [{ name: 'g', value: '9.8' }, { name: 'c', value: '3e8' }] })
  expect(screen.getByRole('group', { name: 'Constant 1' })).toBeVisible()
  expect(screen.getByRole('group', { name: 'Constant 2' })).toBeVisible()
})

test('a save that kept nothing says “Nothing changed” and claims no save', async () => {
  const user = userEvent.setup()
  const save = panel(undefined, vi.fn(() => ({ changed: false })))
  await user.click(screen.getByRole('button', { name: 'Add method' }))
  await user.type(screen.getByLabelText('Method'), 'Energy first')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent('Nothing changed.')
  expect(screen.getByRole('status')).not.toHaveTextContent('saved')
})

test('a saved change underneath keeps unsaved typing and says so', async () => {
  const user = userEvent.setup()
  const show = (contract?: ClassContract) => (
    <SubjectSettings data={subject(contract)} save={vi.fn()} saveContract={vi.fn(() => ({ changed: true }))} close={vi.fn()} />
  )
  const { rerender } = render(show({ constants: [{ name: 'g', value: '9.8' }] }))
  await user.clear(screen.getByLabelText('Value'))
  await user.type(screen.getByLabelText('Value'), '9.80')
  rerender(show({ constants: [{ name: 'g', value: '9.81' }] }))
  expect(screen.getByLabelText('Value')).toHaveValue('9.80')
  expect(screen.getByText('The saved contract changed. Your edits are still here.')).toBeVisible()
})

test('a saved change with nothing unsaved refills the boxes', () => {
  const show = (contract?: ClassContract) => (
    <SubjectSettings data={subject(contract)} save={vi.fn()} saveContract={vi.fn(() => ({ changed: true }))} close={vi.fn()} />
  )
  const { rerender } = render(show({ constants: [{ name: 'g', value: '9.8' }] }))
  rerender(show({ constants: [{ name: 'g', value: '9.81' }] }))
  expect(screen.getByLabelText('Value')).toHaveValue('9.81')
  expect(screen.queryByText('The saved contract changed. Your edits are still here.')).not.toBeInTheDocument()
})


test('changing the exam rule during an active sitting is refused and announced without claiming a save', async () => {
  const user = userEvent.setup()
  const before: Subject = {
    ...newSubject('s1', 'Physics'),
    contract: { exam: { sheet: 'No sheets', date: '2026-12-20' } },
    sitting: sittingRun.parse({
      id: 'sit-settings',
      startedAt: 100,
      day: '2026-12-14',
      status: 'active',
      timing: { mode: 'untimed' },
      clockVisible: false,
      itemIds: ['item-1'],
    }),
  }
  let live = before
  const saveContract = vi.fn((edit: Omit<ClassContract, 'updatedAt'>) => {
    const result = updateContract(live, { replace: edit }, { now: 500 }, 'learner')
    if (result.reason) return { refusal: result.reason, changed: false }
    live = result.data
    return { changed: !!result.saved }
  })
  render(<SubjectSettings data={before} save={vi.fn()} saveContract={saveContract} close={vi.fn()} />)
  await user.click(screen.getByText('Exam'))
  await user.clear(screen.getByLabelText('Exam sheet'))
  await user.type(screen.getByLabelText('Exam sheet'), 'One side')
  expect(screen.getByLabelText('Exam sheet')).toHaveAccessibleName('Exam sheet')
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(saveContract).toHaveBeenCalled()
  expect(live).toBe(before)
  expect(screen.getByRole('status')).toHaveTextContent(
    'Exam rules cannot change during a sitting. Finish or abandon the sitting first.',
  )
  expect(screen.getByRole('status')).not.toHaveTextContent('saved')
})

test('an impossible calendar date is flagged inline and blocks Save', async () => {
  const user = userEvent.setup()
  const save = panel({ exam: { date: '2026-12-21' } })
  await user.click(screen.getByText('Exam'))
  await user.clear(screen.getByLabelText('Exam date'))
  await user.type(screen.getByLabelText('Exam date'), '2026-02-30')
  expect(screen.getByText('Use a real date like 2026-12-20.')).toBeVisible()
  expect(screen.getByLabelText('Exam date')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: 'Save contract' })).toBeDisabled()
  await user.clear(screen.getByLabelText('Exam date'))
  await user.type(screen.getByLabelText('Exam date'), '2024-02-29')
  expect(screen.queryByText('Use a real date like 2026-12-20.')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Save contract' }))
  expect(save).toHaveBeenCalledWith({ exam: { date: '2024-02-29' } })
})
