import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { FadedExample } from './FadedExample'

const steps = [
  { how: 'Move the constant term to the right.', why: 'It isolates the unknown.' },
  { how: 'Divide both sides by two.', why: 'Two is the coefficient of x.' },
  { how: 'Check by substituting back.', why: 'Substitution catches a slip.' },
] as const

function region() {
  return within(screen.getByRole('region', { name: 'Faded worked example' }))
}

test('a faded worked example starts fully worked and hides the last step first', () => {
  render(<FadedExample steps={steps} />)
  expect(region().getByText(steps[0].how)).toBeVisible()
  expect(region().getByText(steps[1].how)).toBeVisible()
  expect(region().getByText(steps[2].how)).toBeVisible()
  expect(region().queryByRole('textbox')).not.toBeInTheDocument()
  expect(region().queryByRole('button', { name: /compare/i })).not.toBeInTheDocument()

  fireEvent.click(region().getByRole('button', { name: 'Hide last step' }))
  expect(region().queryByText(steps[2].how)).not.toBeInTheDocument()
  expect(region().getByText(steps[1].how)).toBeVisible()
  expect(region().getByLabelText('Your attempt for step 3')).toBeVisible()
  expect(region().getByRole('button', { name: 'Compare step 3' })).toBeVisible()
})

test('learner writes an attempt, compares with the hidden step, then fades one more and resets', () => {
  render(<FadedExample steps={steps} />)
  fireEvent.click(region().getByRole('button', { name: 'Hide last step' }))
  const attempt = region().getByLabelText('Your attempt for step 3')
  fireEvent.change(attempt, { target: { value: 'Substitute x = 4 back in.' } })
  expect(attempt).toHaveValue('Substitute x = 4 back in.')
  expect(region().queryByText(steps[2].how)).not.toBeInTheDocument()

  fireEvent.click(region().getByRole('button', { name: 'Compare step 3' }))
  expect(region().getByText(steps[2].how)).toBeVisible()
  expect(region().getByText(steps[2].why)).toBeVisible()
  expect(region().getByRole('status')).toHaveTextContent('Step 3')
  expect(region().getByLabelText('Your attempt for step 3')).toHaveValue('Substitute x = 4 back in.')

  fireEvent.click(region().getByRole('button', { name: 'Hide another step' }))
  expect(region().queryByText(steps[1].how)).not.toBeInTheDocument()
  expect(region().getByLabelText('Your attempt for step 2')).toBeVisible()
  expect(region().getByText(steps[0].how)).toBeVisible()
  expect(region().queryByRole('button', { name: /Hide/ })).not.toBeInTheDocument()

  fireEvent.click(region().getByRole('button', { name: 'Reset' }))
  expect(region().getByText(steps[1].how)).toBeVisible()
  expect(region().getByText(steps[2].how)).toBeVisible()
  expect(region().queryByRole('textbox')).not.toBeInTheDocument()
  expect(region().getByRole('button', { name: 'Hide last step' })).toBeVisible()

  fireEvent.click(region().getByRole('button', { name: 'Hide last step' }))
  expect(region().getByLabelText('Your attempt for step 3')).toHaveValue('')
  expect(region().queryByText(steps[2].how)).not.toBeInTheDocument()
  expect(region().getByRole('button', { name: 'Compare step 3' })).toBeVisible()
})

test('fading stops with the first step as setup even when only two steps exist', () => {
  render(<FadedExample steps={steps.slice(0, 2)} />)
  fireEvent.click(region().getByRole('button', { name: 'Hide last step' }))
  expect(region().getByText(steps[0].how)).toBeVisible()
  expect(region().getByLabelText('Your attempt for step 2')).toBeVisible()
  expect(region().queryByRole('button', { name: /Hide/ })).not.toBeInTheDocument()
})

test('a single-step walkthrough remains fully worked with nothing to fade', () => {
  render(<FadedExample steps={steps.slice(0, 1)} />)
  expect(region().getByText(steps[0].how)).toBeVisible()
  expect(region().queryByRole('button', { name: /Hide/ })).not.toBeInTheDocument()
  expect(region().queryByRole('textbox')).not.toBeInTheDocument()
})
