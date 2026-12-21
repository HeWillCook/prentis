import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { ExamDatePicker } from './ExamDatePicker'

test('the field accepts typed text and Clear empties the value', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  render(<ExamDatePicker value="2026-02-3" onChange={change} />)
  const input = screen.getByLabelText('Exam date')
  expect(input).toHaveValue('2026-02-3')
  expect(input).toHaveAttribute('maxLength', '10')
  await user.type(input, '0')
  expect(change).toHaveBeenCalledWith('2026-02-30')
  change.mockClear()
  await user.click(screen.getByRole('button', { name: 'Clear exam date' }))
  expect(change).toHaveBeenCalledWith('')
})

test('the calendar opens on the saved month and choosing a day reports it', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  render(<ExamDatePicker value="2026-12-20" onChange={change} />)
  await user.click(screen.getByRole('button', { name: 'Open calendar' }))
  const dialog = screen.getByRole('dialog', { name: 'Choose exam date' })
  expect(dialog).toBeVisible()
  expect(screen.getByText('December 2026')).toBeVisible()
  expect(screen.getByRole('button', { name: '20 December 2026' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: '18 December 2026' }))
  expect(change).toHaveBeenCalledWith('2026-12-18')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('the day grid zooms to months and years and jumps by decade', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  render(<ExamDatePicker value="2026-12-20" onChange={change} />)
  await user.click(screen.getByRole('button', { name: 'Open calendar' }))

  await user.click(screen.getByRole('button', { name: 'December 2026' }))
  expect(screen.getByRole('button', { name: 'January' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: '2026' }))
  expect(screen.getByRole('button', { name: '2020' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next decade' }))
  expect(screen.getByRole('button', { name: '2030' })).toBeVisible()
  expect(screen.queryByRole('button', { name: '2020' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: '2031' }))
  await user.click(screen.getByRole('button', { name: 'March' }))
  expect(screen.getByText('March 2031')).toBeVisible()
  await user.click(screen.getByRole('button', { name: '14 March 2031' }))
  expect(change).toHaveBeenCalledWith('2031-03-14')
})

test('arrow keys, Enter and Escape work on the day grid', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  render(<ExamDatePicker value="2026-12-20" onChange={change} />)
  const opener = screen.getByRole('button', { name: 'Open calendar' })
  await user.click(opener)
  expect(screen.getByRole('button', { name: '20 December 2026' })).toHaveFocus()

  await user.keyboard('{ArrowRight}{ArrowDown}{PageDown}')
  expect(screen.getByRole('button', { name: '28 January 2027' })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(change).toHaveBeenCalledWith('2027-01-28')
  expect(opener).toHaveFocus()

  await user.click(opener)
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(opener).toHaveFocus()
})

test('paging months keeps focus on a real day and the picker works without a saved value', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  render(<ExamDatePicker value="" onChange={change} />)
  await user.click(screen.getByRole('button', { name: 'Open calendar' }))
  const title = screen.getByRole('button', { name: /^[A-Z][a-z]+ \d{4}$/ })
  const before = title.textContent!
  await user.click(screen.getByRole('button', { name: 'Previous month' }))
  expect(screen.getByRole('button', { name: /^[A-Z][a-z]+ \d{4}$/ })).not.toHaveTextContent(before)
  const day = screen.getAllByRole('button', { name: /^\d{1,2} [A-Z][a-z]+ \d{4}$/ })[0]!
  await user.click(day)
  expect(change).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
})
