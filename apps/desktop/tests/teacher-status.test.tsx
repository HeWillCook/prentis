import { act, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { TeacherStatusBubble } from '../src/ui/TeacherStatus'

afterEach(() => vi.useRealTimers())

test('the elapsed time counts from when the request started, even after the bubble is shown again', () => {
  vi.useFakeTimers()
  const since = Date.now()
  const first = render(<TeacherStatusBubble stage="Thinking" since={since} />)
  act(() => vi.advanceTimersByTime(12_000))
  expect(first.container.textContent).toContain('12 s')
  first.unmount()
  // The learner looked away; the bubble is drawn again later in the same turn.
  act(() => vi.advanceTimersByTime(3_000))
  const again = render(<TeacherStatusBubble stage="Thinking" since={since} />)
  act(() => vi.advanceTimersByTime(1_000))
  expect(again.container.textContent).toContain('16 s')
})
