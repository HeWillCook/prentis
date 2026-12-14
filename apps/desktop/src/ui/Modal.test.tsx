import { useRef } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { Modal } from './StudySetup'

test('a modal without an initial focus keeps its existing behaviour', () => {
  render(
    <Modal title="Your teacher" close={vi.fn()}>
      <label>
        Name
        <input required />
      </label>
    </Modal>,
  )
  expect(screen.getByRole('textbox')).toHaveFocus()
})

test('an initial focus ref decides where the dialog starts', () => {
  function Panel() {
    const second = useRef<HTMLInputElement>(null)
    return (
      <Modal title="Packs" close={vi.fn()} initialFocus={second}>
        <input aria-label="first" />
        <input aria-label="second" ref={second} />
      </Modal>
    )
  }
  render(<Panel />)
  expect(screen.getByLabelText('second')).toHaveFocus()
})

test('Escape asks the panel to cancel, so one dialog can do something first', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  const cancel = vi.fn()
  render(
    <Modal title="Packs" close={close} onCancel={cancel}>
      <button type="button">Inside</button>
    </Modal>,
  )
  // A dialog focuses its first control, so Escape arrives from inside it.
  await user.click(screen.getByRole('button', { name: 'Inside' }))
  await user.keyboard('{Escape}')
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(close).not.toHaveBeenCalled()
})
