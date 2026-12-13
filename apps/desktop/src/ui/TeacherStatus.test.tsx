import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { TeacherStatus } from './TeacherStatus'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
})
afterEach(() => {
  vi.useRealTimers()
})

test('a quick reply shows no counter; a long one shows elapsed time without announcing it', () => {
  const { rerender } = render(<TeacherStatus stage="Thinking" />)
  act(() => vi.advanceTimersByTime(4000))
  expect(screen.getByRole('status')).toHaveTextContent(/^Thinking…$/)
  expect(screen.queryByText(/\d+ s$/)).toBeNull()
  act(() => vi.advanceTimersByTime(18000))
  expect(screen.getByText('22 s')).toHaveAttribute('aria-hidden', 'true')
  rerender(<TeacherStatus stage="Designing a drawing" />)
  // The phase changes the announcement; the request's clock keeps running.
  expect(screen.getByRole('status')).toHaveTextContent(/^Designing a drawing…$/)
  expect(screen.getByText('22 s')).toBeVisible()
})
