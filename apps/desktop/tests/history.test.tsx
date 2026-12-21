import { expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Shell } from '../src/ui'
import { Thread } from '../src/ui/Thread'
import { demoTeacher } from '../src/adapters'
import type { Draft, StudyStore } from '../src/contracts'

function memory() {
  let draft: Draft | null = null
  let revision = 0
  let close = () => {}
  const store: StudyStore = {
    load: async () => ({ draft, revision }),
    async saveDraft(next, expected) {
      if (expected !== revision) throw new Error()
      draft = structuredClone(next)
      return ++revision
    },
    async watchClose(callback) { close = callback },
    finishClose: vi.fn(async () => {}),
  }
  return { store, close: () => close() }
}

test('saved practice flushes the current step and unsent questions before closing', async () => {
  const user = userEvent.setup()
  const { store, close } = memory()
  const teacher = demoTeacher(0)
  const app = <Shell mode="local" store={store} teacher={teacher}><Thread teacher={teacher} /></Shell>
  const first = render(app)
  await user.click(screen.getByRole('button', { name: /saved practice/i }))
  await user.click(await screen.findByRole('button', { name: 'Start timeline' }))
  await user.click(await screen.findByLabelText('Previous step'))
  await user.click(screen.getByRole('button', { name: 'Text' }))
  await user.type(screen.getByLabelText('Ask a question'), 'What is a signal?')
  close()
  await waitFor(() => expect(store.finishClose).toHaveBeenCalled())
  first.unmount()
  render(app)
  await user.click(screen.getByRole('button', { name: /saved practice/i }))
  expect(await screen.findByLabelText('Ask a question')).toHaveValue('What is a signal?')
  expect(screen.getByText(/Step 1 of 5/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Text' })).toHaveAttribute('aria-pressed', 'true')
})

test('a failed close keeps unsaved work visible until the learner decides', async () => {
  const user = userEvent.setup()
  const { store, close } = memory()
  render(<Shell mode="local" store={store} teacher={demoTeacher(0)} />)
  await user.click(screen.getByRole('button', { name: /saved practice/i }))
  await user.click(await screen.findByRole('button', { name: 'Start timeline' }))
  await user.type(await screen.findByLabelText('Ask a question'), 'Unsaved')
  vi.spyOn(store, 'saveDraft').mockRejectedValue(new Error('Conflict'))
  close()
  expect(await screen.findByText('Quit without saving')).toBeVisible()
  expect(store.finishClose).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Ask a question')).toHaveValue('Unsaved')
})

test('failed submission save blocks feedback and keeps a retryable draft', async () => {
  const user = userEvent.setup()
  const { store } = memory()
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  render(<Shell mode="local" store={store} teacher={teacher} />)
  await user.click(screen.getByRole('button', { name: /saved practice/i }))
  await user.click(await screen.findByRole('button', { name: 'Start timeline' }))
  await user.click(await screen.findByRole('button', { name: 'Stays asleep' }))
  await user.selectOptions(screen.getByLabelText('My reasoning'), 'Only workers on the list receive a signal.')
  await user.click(screen.getByText('Review answer'))
  const save = vi.spyOn(store, 'saveDraft').mockRejectedValue(new Error('Full'))
  await user.click(screen.getByText('Send answer'))
  expect(await screen.findByText('Retry save')).toBeVisible()
  expect(stream).not.toHaveBeenCalled()
  save.mockRestore()
  await user.click(screen.getByText('Retry save'))
  await user.click(await screen.findByText('Retry'))
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(1))
  expect((await store.load()).draft).toMatchObject({ lesson: { submissions: [{ correct: true }] } })
})

test('a new thread tests a different task without disturbing the original work', async () => {
  const user = userEvent.setup()
  const { store } = memory()
  const teacher = demoTeacher(0)
  render(<Shell mode="local" store={store} teacher={teacher} />)
  await user.click(screen.getByRole('button', { name: /saved practice/i }))
  await user.click(await screen.findByRole('button', { name: 'Start timeline' }))
  await user.click(await screen.findByRole('button', { name: 'Stays asleep' }))
  await user.selectOptions(screen.getByLabelText('My reasoning'), 'Only workers on the list receive a signal.')
  await user.click(screen.getByText('Review answer'))
  await user.click(screen.getByText('Send answer'))
  await screen.findByText(/You distinguished/)
  await user.click(screen.getByRole('button', { name: 'View progress: 2 of 4 milestones' }))
  expect(await screen.findByText('1 of 2 topics practiced')).toBeVisible()
  expect(screen.getAllByText('Independent')).toHaveLength(2)
  await user.click(screen.getByRole('button', { name: 'Start photo export' }))
  expect(await screen.findByText(/Finish export/)).toBeVisible()
  expect(screen.getByText('Subscribe first')).toBeVisible()
  await user.click(screen.getByRole('checkbox', { name: 'Timeline first' }))
  expect(screen.queryByText(/You distinguished/)).not.toBeInTheDocument()
  for (const action of ['Finish export', 'Publish event']) {
    for (let step = 0; step < 2; step++) {
      await user.click(screen.getByLabelText('Move ' + action + ' earlier'))
    }
  }
  await user.click(screen.getByText(/A prior finish/))
  await user.click(screen.getByText('Check my work'))
  expect(await screen.findByText(/Your order misses completion/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'View progress: 3 of 4 milestones' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  expect(await screen.findByText('Transfer demonstrated')).toBeVisible()
  await user.click(await screen.findByRole('button', { name: 'Open topic: Event subscriptions' }))
  await user.click(await screen.findByText('Answer history'))
  await user.click(screen.getByText('Recheck explanation'))
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  expect(await screen.findByText(/Interpretation set aside/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await user.click(await screen.findByRole('button', { name: 'Open topic: Event subscriptions' }))
  await user.click(await screen.findByText('Answer history'))
  await user.click(await screen.findByText('Undo correction'))
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await user.click(await screen.findByRole('button', { name: 'Practice again' }))
  await user.click(screen.getByLabelText('Move Publish event later'))
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await user.click(await screen.findByRole('button', { name: 'Learn' }))
  expect(await screen.findByRole('button', { name: 'Check my work' })).toBeEnabled()
  expect(screen.queryByText(/Your order misses completion/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await screen.findByText('Transfer demonstrated')
  await user.click(await screen.findByRole('button', { name: 'Open topic: Missed wake-ups' }))
  await user.click(await screen.findByText('Answer history'))
  await user.click(screen.getByText('Mark reasoning uncertain'))
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await screen.findByText('2 of 2 topics practiced')
  expect(screen.queryByText('Transfer demonstrated')).not.toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Open topic: Missed wake-ups' }))
  await user.click(await screen.findByRole('button', { name: 'Resume timeline' }))
  expect(await screen.findByText(/Interpretation set aside/)).toBeVisible()
  expect(screen.getByText('Back to prediction')).toBeVisible()
})

test('Photo export uses the same multiline composer with its own local replies', async () => {
  const { store } = memory()
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  const user = userEvent.setup()
  render(<Shell mode="local" store={store} teacher={teacher} />)
  await user.click(screen.getByText('Open saved practice'))
  await user.click(await screen.findByRole('button', { name: 'Learn: Event subscriptions' }))
  const field = await screen.findByLabelText('Ask a question')
  await user.type(field, 'What is{Shift>}{Enter}{/Shift}a flag?')
  expect(field).toHaveValue('What is\na flag?')
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/flag records/i)).toBeVisible()
  expect(stream).not.toHaveBeenCalled()
})

test('the photo teacher can save a reply to the correct activity without creating evidence', async () => {
  const { store } = memory()
  const user = userEvent.setup()
  render(<Shell mode="local" store={store} teacher={demoTeacher(0)} />)
  await user.click(screen.getByText('Open saved practice'))
  await user.click(await screen.findByRole('button', { name: 'Learn: Event subscriptions' }))
  await user.type(await screen.findByLabelText('Ask a question'), 'What is a flag?{Enter}')
  const text = screen.getByText(/flag records/i).textContent
  await user.click(screen.getByRole('button', { name: 'Save reply' }))
  expect(screen.getByLabelText('Note text')).toHaveValue(text)
  await user.click(screen.getByText('Save artifact'))
  await user.click(screen.getByRole('button', { name: 'Artifacts' }))
  await screen.findByText('What is a flag?')
  const { draft } = await store.load()
  expect(draft?.artifacts).toMatchObject([{ activityId: 'photo-export', body: text, origin: 'teacher' }])
  expect(draft?.challenge.attempts).toEqual([])
})
