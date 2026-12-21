import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { Shell } from '../src/ui/Shell'

vi.mock('../src/ui/Thread', () => ({
  Thread: (): never => {
    throw new Error('The shell failed to render.')
  },
}))

test('a Thread render error in Shell offers at most one Try again and a way back to subjects', async () => {
  const user = userEvent.setup()
  render(<Shell mode="demo" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  expect(screen.getByRole('button', { name: 'Back to subjects' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Back to subjects' }))
  expect(await screen.findByRole('heading', { name: 'Welcome to Prentis' })).toBeVisible()
})
