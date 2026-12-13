import { fireEvent, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { AnnotatedEquation } from '../src/ui/AnnotatedEquation'

const parts = [
  { symbol: 'c', label: 'Damping', role: 'Controls decay', color: 'gold' },
  { symbol: '\\omega', label: 'Frequency', role: 'Sets the swing rate' },
]

test('hovering a symbol in the equation says what it is, and clicking keeps it open with Ask', async () => {
  const ask = vi.fn()
  const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={ask} />)
  const term = view.container.querySelector<HTMLElement>('[data-part="0"]')!
  expect(term.classList.contains('eq-term')).toBe(true)
  fireEvent.pointerOver(term)
  expect(view.container.querySelector('.eq-tip')?.textContent).toContain('Controls decay')
  expect(view.container.querySelector('.eq-tip button')).toBeNull()
  fireEvent.click(term)
  await userEvent.setup().click(view.container.querySelector<HTMLElement>('.eq-tip button')!)
  expect(ask).toHaveBeenCalledWith(parts[0])
})

test('the keyboard reaches every term, including one the equation does not show', async () => {
  const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={() => {}} />)
  // ω is not in this equation: it is listed underneath rather than lost.
  expect(view.container.querySelector('.eq-also')?.textContent).toContain('Frequency')
  const user = userEvent.setup()
  await user.tab()
  expect(view.container.querySelector('.eq-math')).toHaveFocus()
  await user.keyboard('{ArrowRight}')
  expect(view.container.querySelector('.eq-live')?.textContent).toBe('Damping: Controls decay')
  await user.keyboard('{ArrowRight}')
  expect(view.container.querySelector('.eq-live')?.textContent).toBe('Frequency: Sets the swing rate')
  await user.keyboard('{Escape}')
  expect(view.container.querySelector('.eq-tip')).toBeNull()
})
