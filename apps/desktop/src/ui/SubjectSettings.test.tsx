import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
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
  const boxes = within(screen.getByRole('group', { name: 'Packs this subject uses' })).getAllByRole('checkbox')
  expect(boxes).toHaveLength(packId.options.length)
  for (const box of boxes) expect(box).not.toBeChecked()
  for (const label of Object.values(packLabels)) {
    expect(screen.getByRole('checkbox', { name: label })).toBeVisible()
  }
})

test('the first pack holds focus when the panel opens', () => {
  render(<SubjectSettings data={subject()} save={vi.fn()} close={vi.fn()} />)
  expect(screen.getByRole('checkbox', { name: packLabels['math-stats'] })).toHaveFocus()
})

test('an explicit list shows the subject’s packs without the legacy notice', () => {
  render(<SubjectSettings data={subject(['math-stats'])} save={vi.fn()} close={vi.fn()} />)
  expect(screen.queryByText(/Not chosen yet/)).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: packLabels['math-stats'] })).toBeChecked()
  expect(screen.getByText(/^Chosen: Math & statistics$/)).toBeVisible()
})

test('the state line follows the boxes, not only what is saved', async () => {
  const user = userEvent.setup()
  render(<SubjectSettings data={subject()} save={vi.fn()} close={vi.fn()} />)
  expect(screen.getByText('Not chosen yet: the teacher gets every tool.')).toBeVisible()
  await user.click(screen.getByRole('checkbox', { name: packLabels.chemistry }))
  await user.click(screen.getByRole('checkbox', { name: packLabels['physics-eng'] }))
  // Names follow the checklist order, the same order the saved list is stored in.
  expect(screen.getByText('Not saved yet: Physics & engineering, Chemistry.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  // The save reaches the room, which is what updates the saved state.
  expect(screen.getByText(/^Not saved yet:/)).toBeVisible()
})

test('saved core only names itself and saved changes read as unsaved', async () => {
  const user = userEvent.setup()
  render(<SubjectSettings data={subject([])} save={vi.fn()} close={vi.fn()} />)
  expect(screen.getByText('Core only: the teacher gets no pack tools.')).toBeVisible()
  await user.click(screen.getByRole('checkbox', { name: packLabels.computing }))
  expect(screen.getByText('Not saved yet: Computing.')).toBeVisible()
})

test('a change from elsewhere while the panel is open resyncs the ticks', () => {
  const { rerender } = render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={vi.fn()} />)
  expect(screen.getByRole('checkbox', { name: packLabels.chemistry })).toBeChecked()
  rerender(<SubjectSettings data={subject(['computing'])} save={vi.fn()} close={vi.fn()} />)
  expect(screen.getByRole('checkbox', { name: packLabels.chemistry })).not.toBeChecked()
  expect(screen.getByRole('checkbox', { name: packLabels.computing })).toBeChecked()
  expect(screen.getByText('Chosen: Computing')).toBeVisible()
})

test('Save is disabled until the boxes differ from what is saved', async () => {
  const user = userEvent.setup()
  render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={vi.fn()} />)
  const save = screen.getByRole('button', { name: 'Save packs' })
  expect(save).toBeDisabled()
  await user.click(screen.getByRole('checkbox', { name: packLabels['math-stats'] }))
  expect(save).toBeEnabled()
  await user.click(screen.getByRole('checkbox', { name: packLabels['math-stats'] }))
  expect(save).toBeDisabled()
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

test('a legacy subject with nothing ticked has nothing to save', () => {
  render(<SubjectSettings data={subject()} save={vi.fn()} close={vi.fn()} />)
  expect(screen.getByRole('button', { name: 'Save packs' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Give the teacher every tool' })).not.toBeInTheDocument()
})

test('a saved list can go back to every tool, with Undo like any other save', async () => {
  const user = userEvent.setup()
  const save = vi.fn()
  render(<SubjectSettings data={subject(['chemistry'])} save={save} close={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: 'Give the teacher every tool' }))
  expect(save).toHaveBeenCalledWith(undefined)
  expect(screen.getByRole('status')).toHaveTextContent('the teacher gets every tool')
})

test('Escape dismisses the warning first and closes the panel only after that', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={close} />)
  await user.click(screen.getByRole('checkbox', { name: packLabels.chemistry }))
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  expect(screen.getByRole('alert')).toBeVisible()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: 'Subject settings' })).toBeVisible()
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('checkbox', { name: packLabels['math-stats'] })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(close).toHaveBeenCalled()
})

test('after saving core only, focus moves to a control that is still there', async () => {
  const user = userEvent.setup()
  render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={vi.fn()} />)
  await user.click(screen.getByRole('checkbox', { name: packLabels.chemistry }))
  await user.click(screen.getByRole('button', { name: 'Save packs' }))
  await user.click(screen.getByRole('button', { name: 'Save core only' }))
  expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus()
})

test('Escape asks before discarding unsaved contract changes, then closes', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={close} />)
  await user.click(screen.getByRole('button', { name: 'Add notation' }))
  await user.type(screen.getByLabelText('Notation'), 'μ(x)')
  await user.keyboard('{Escape}')
  expect(screen.getByRole('alert')).toHaveTextContent('Discard contract changes?')
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  // The field the learner was typing in gets focus back, not merely the first control.
  expect(screen.getByLabelText('Notation')).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(screen.getByRole('alert')).toBeVisible()
  await user.keyboard('{Escape}')
  expect(close).toHaveBeenCalled()
})

test('the Close button asks before discarding unsaved contract changes', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={close} />)
  await user.click(screen.getByRole('button', { name: 'Add notation' }))
  await user.type(screen.getByLabelText('Notation'), 'μ(x)')
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Discard contract changes?')
  expect(close).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Discard' }))
  expect(close).toHaveBeenCalled()
})

test('Escape closes without asking when the contract has no unsaved changes', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  render(<SubjectSettings data={subject()} save={vi.fn()} close={close} />)
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(close).toHaveBeenCalled()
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

test('Accessibility sits below Packs and the class contract and saves through the room', async () => {
  const user = userEvent.setup()
  const saveAccess = vi.fn(() => true)
  render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={vi.fn()} saveAccess={saveAccess} />)
  const headings = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
  expect(headings.indexOf('Accessibility')).toBeGreaterThan(headings.indexOf('Class contract'))
  expect(headings.indexOf('Class contract')).toBeGreaterThan(headings.indexOf('Packs'))
  await user.click(screen.getByRole('radio', { name: 'Larger' }))
  await user.click(screen.getByRole('button', { name: 'Save accessibility' }))
  expect(saveAccess).toHaveBeenCalledWith({ textSize: 'larger' })
  expect(screen.getByRole('status')).toHaveTextContent('Accessibility saved. Undo is in History.')
})

test('Escape closes with unsaved accessibility choices, like the packs list', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  render(<SubjectSettings data={subject(['chemistry'])} save={vi.fn()} close={close} />)
  await user.click(screen.getByRole('radio', { name: 'Larger' }))
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(close).toHaveBeenCalled()
})
