import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { newSubject } from '../app'
import { packId, packLabels, type Subject } from '../contracts'
import { SubjectSettings } from './SubjectSettings'

function subject(packs?: Subject['packs']): Subject {
  const base = newSubject('s1', 'Differential equations')
  return packs === undefined ? base : { ...base, packs }
}

test('a subject with no packs says so, leaves every box unchecked and offers a way in', () => {
  render(<SubjectSettings data={subject()} save={vi.fn()} close={vi.fn()} />)
  expect(screen.getByRole('heading', { name: 'Subject settings' })).toBeVisible()
  expect(screen.getByText(/Not chosen yet: the teacher gets every tool/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Choose packs' })).toBeVisible()
  const boxes = screen.getAllByRole('checkbox')
  expect(boxes).toHaveLength(packId.options.length)
  for (const box of boxes) expect(box).not.toBeChecked()
  for (const label of Object.values(packLabels)) {
    expect(screen.getByRole('checkbox', { name: label })).toBeVisible()
  }
})

test('an explicit list shows the subject’s packs without the legacy notice', () => {
  render(<SubjectSettings data={subject(['math-stats'])} save={vi.fn()} close={vi.fn()} />)
  expect(screen.queryByText(/Not chosen yet/)).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: packLabels['math-stats'] })).toBeChecked()
  expect(screen.getByText(/^Chosen: Math & statistics$/)).toBeVisible()
})

test('checking packs saves the list and announces it politely', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
  render(<SubjectSettings data={subject(['chemistry'])} save={save} close={vi.fn()} />)
  await user.click(screen.getByRole('checkbox', { name: packLabels['math-stats'] }))
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  expect(save).toHaveBeenCalledWith(['math-stats', 'chemistry'])
  expect(screen.getByRole('status')).toHaveTextContent('Packs saved. Undo is in History.')
})

test('saving no packs warns in plain words first and says nothing is deleted', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
  render(<SubjectSettings data={subject(['chemistry'])} save={save} close={vi.fn()} />)
  await user.click(screen.getByRole('checkbox', { name: packLabels.chemistry }))
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  expect(save).not.toHaveBeenCalled()
  const warning = screen.getByRole('alert')
  expect(warning).toHaveTextContent(/core only/i)
  expect(warning).toHaveTextContent(/no pack tools or instructions/i)
  expect(warning).toHaveTextContent(/deletes nothing/i)
  await user.click(screen.getByRole('button', { name: 'Save core only' }))
  expect(save).toHaveBeenCalledWith([])
})

test('a legacy subject can choose core only, with the same warning', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
  render(<SubjectSettings data={subject()} save={save} close={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent(/core only/i)
  await user.click(screen.getByRole('button', { name: 'Save core only' }))
  expect(save).toHaveBeenCalledWith([])
})

test('Escape closes the panel and returns focus to where the learner was', async () => {
  const user = userEvent.setup()
  function Harness() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Subject settings
        </button>
        {open && <SubjectSettings data={subject()} save={vi.fn()} close={() => setOpen(false)} />}
      </>
    )
  }
  render(<Harness />)
  const trigger = screen.getByRole('button', { name: 'Subject settings' })
  await user.click(trigger)
  expect(screen.getByRole('dialog', { name: 'Subject settings' })).toBeVisible()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
})
