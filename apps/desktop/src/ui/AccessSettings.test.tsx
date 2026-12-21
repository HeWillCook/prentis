import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { Access } from '../app'
import { AccessSettings } from './AccessSettings'

function show(access?: Access, save = vi.fn(() => true), announce = vi.fn()) {
  render(<AccessSettings access={access} save={save} announce={announce} />)
  return { save, announce }
}

test('the section explains itself and offers labelled choices, not a wall of switches', () => {
  show()
  expect(screen.getByRole('heading', { name: 'Accessibility' })).toBeVisible()
  expect(screen.getByText('These change how this subject looks and moves. Nothing here is sent to the teacher.')).toBeVisible()
  expect(screen.getAllByRole('radio', { name: 'Standard' })).toHaveLength(3)
  expect(screen.getByRole('radio', { name: 'Large' })).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Larger' })).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Roomier' })).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Narrow' })).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Follow the system' })).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Reduce motion' })).toBeVisible()
  expect(screen.getByRole('checkbox', { name: 'Line focus' })).toBeVisible()
  expect(screen.getByRole('checkbox', { name: 'Show clocks and timers' })).toBeVisible()
})

test('the line focus hint describes pointer lines and Tab whole blocks, not arrow-key line stepping', () => {
  show()
  const hint = screen.getByText(/Dims the other lines while you read/)
  expect(hint).toHaveTextContent(
    'Dims the other lines while you read. The line under your pointer comes forward. With the keyboard, Tab brings a whole block forward.',
  )
  expect(hint).not.toHaveTextContent(/[↑↓]/)
  expect(hint).not.toHaveTextContent(/line by line/i)
})

test('the preview follows the draft before anything is saved', async () => {
  const user = userEvent.setup()
  show()
  const preview = screen.getByTestId('access-preview')
  expect(preview).not.toHaveAttribute('data-text-size')
  await user.click(screen.getByRole('radio', { name: 'Larger' }))
  expect(preview).toHaveAttribute('data-text-size', 'larger')
  await user.click(screen.getByRole('radio', { name: 'Roomier' }))
  expect(preview).toHaveAttribute('data-spacing', 'roomy')
  await user.click(screen.getByRole('radio', { name: 'Narrow' }))
  expect(preview).toHaveAttribute('data-measure', 'narrow')
})

test('Save is disabled until a choice differs from what is saved', async () => {
  const user = userEvent.setup()
  const { save } = show({ textSize: 'large' })
  expect(screen.getByRole('radio', { name: 'Large' })).toBeChecked()
  const button = screen.getByRole('button', { name: 'Save accessibility' })
  expect(button).toBeDisabled()
  await user.click(screen.getByRole('radio', { name: 'Larger' }))
  expect(button).toBeEnabled()
  await user.click(screen.getByRole('radio', { name: 'Large' }))
  expect(button).toBeDisabled()
  expect(save).not.toHaveBeenCalled()
})

test('saving sends only what differs and announces the saved change', async () => {
  const user = userEvent.setup()
  const { save, announce } = show()
  await user.click(screen.getByRole('radio', { name: 'Large' }))
  await user.click(screen.getByRole('checkbox', { name: 'Show clocks and timers' }))
  await user.click(screen.getByRole('button', { name: 'Save accessibility' }))
  expect(save).toHaveBeenCalledWith({ textSize: 'large', clock: false })
  expect(announce).toHaveBeenCalledWith('Accessibility saved. Undo is in History.')
})

test('a save the room did not make says nothing changed', async () => {
  const user = userEvent.setup()
  const save = vi.fn(() => false)
  const { announce } = show(undefined, save)
  await user.click(screen.getByRole('radio', { name: 'Larger' }))
  await user.click(screen.getByRole('button', { name: 'Save accessibility' }))
  expect(announce).toHaveBeenCalledWith('Nothing changed.')
})

test('the whole section works from the keyboard', async () => {
  const user = userEvent.setup()
  const { save } = show()
  const text = within(screen.getByRole('group', { name: 'Text size' }))
  text.getByRole('radio', { name: 'Standard' }).focus()
  await user.keyboard('{ArrowRight}')
  expect(text.getByRole('radio', { name: 'Large' })).toBeChecked()
  const lineFocus = screen.getByRole('checkbox', { name: 'Line focus' })
  lineFocus.focus()
  await user.keyboard(' ')
  expect(lineFocus).toBeChecked()
  // The last control before Save is the clocks tick, so one Tab reaches Save.
  screen.getByRole('checkbox', { name: 'Show clocks and timers' }).focus()
  await user.tab()
  expect(screen.getByRole('button', { name: 'Save accessibility' })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(save).toHaveBeenCalled()
})
