import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { newSubject } from '../app'
import type { ClassContract, Subject } from '../contracts'
import { SubjectSettings } from './SubjectSettings'

function subject(contract?: ClassContract): Subject {
  const base = newSubject('s1', 'Physics')
  return contract ? { ...base, contract } : base
}

function panel(
  contract?: ClassContract,
  saveContract: (edit: Omit<ClassContract, 'updatedAt'>) => string | undefined = vi.fn(() => undefined),
) {
  render(<SubjectSettings data={subject(contract)} save={vi.fn()} saveContract={saveContract} close={vi.fn()} />)
  return saveContract
}

function capConstants() {
  return Array.from({ length: 24 }, (_, i) => ({ name: 'c' + i, value: '1' }))
}

test('an empty class contract shows the guiding sentence and keeps the optional groups folded', () => {
  panel()
  expect(screen.getByRole('heading', { name: 'Class contract' })).toBeVisible()
  expect(
    screen.getByText('How this class wants work written. The teacher follows it; nothing here changes your progress.'),
  ).toBeVisible()
  expect(screen.getByText('Nothing saved yet.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save contract' })).toBeDisabled()
  for (const name of ['Essay', 'Exam', 'Avoid']) {
    const details = screen.getByText(name).closest('details')
    expect(details).not.toHaveAttribute('open')
  }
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
  panel(undefined, vi.fn(() => refusal))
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
