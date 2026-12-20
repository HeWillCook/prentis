import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import {
  abandon,
  addModule,
  createActivityModule,
  localEntry,
  newSubject,
  startSitting,
  subjectItems,
  submit,
  type Clock,
} from '../src/app'
import { beat, type Subject } from '../src/contracts'
import { SittingSetup } from '../src/ui/SittingSetup'

const tool = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Sitting setup check',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve',
      blocks: [
        { kind: 'checkpoint', id: 'one', prompt: 'SETUP-QUESTION-ONE', answerExpr: '1', why: 'One.' },
        { kind: 'checkpoint', id: 'two', prompt: 'SETUP-QUESTION-TWO', answerExpr: '2', why: 'Two.' },
      ],
    },
  ],
})

function clock(id = 'setup-clock'): Clock {
  return { now: 100, day: '2026-12-14', id: () => id }
}

function subject({ exam = '2026-12-20' as string | null, items = true } = {}): Subject {
  let data = newSubject('setup-subject', 'Calculus')
  data = addModule(data, createActivityModule('beat-mod', tool, 10, [], 'agent', 'algebra', 0, { role: 'primary' }))
  return {
    ...data,
    topics: ['algebra'],
    contract: { exam: exam ? { date: exam } : {} },
    threads: [
      {
        ...data.threads[0]!,
        entries: items ? [{ ...localEntry(tool), topicId: 'algebra' }] : [localEntry()],
        current: 0,
      },
    ],
  }
}

function withSubmittedSitting(subjectData: Subject): Subject {
  const ids = subjectItems(subjectData).map((item) => item.id)
  const started = startSitting(subjectData, clock('old-sitting'), { itemIds: ids })
  expect(started.reason).toBeUndefined()
  const submitted = submit(started.data, clock('submit-clock'), () => '2026-12-14')
  expect(submitted.reason).toBeUndefined()
  return submitted.data
}

test('starts only on an explicit click, uses the actual startSitting state, and keeps the clock hidden', async () => {
  const user = userEvent.setup()
  const data = subject()
  const edit = vi.fn()
  const close = vi.fn()
  render(<SittingSetup data={data} edit={edit} close={close} />)

  expect(edit).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
  const requirements = screen.getByRole('list', { name: 'Sitting requirements' })
  expect(within(requirements).getByText(/2026-12-20/)).toBeVisible()
  expect(within(requirements).getByText('2 items ready.')).toBeVisible()

  const count = screen.getByRole('spinbutton', { name: 'Question count' })
  expect(count).toHaveValue(2)
  expect(screen.getByRole('radio', { name: 'Untimed' })).toBeChecked()
  expect(screen.getByRole('radio', { name: 'Timed' })).not.toBeChecked()
  expect(screen.queryByLabelText('Time limit (minutes)')).not.toBeInTheDocument()
  expect(screen.getByText(/clock starts hidden/i)).toBeVisible()
  expect(screen.getByText(/hints, chat and bank edits are unavailable/i)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Start sitting' }))

  expect(edit).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
  const next = edit.mock.calls[0]![0] as Subject
  expect(next.sitting).toMatchObject({
    status: 'active',
    clockVisible: false,
    timing: { mode: 'untimed' },
  })
  expect(next.sitting?.itemIds).toHaveLength(2)
  expect(next.sitting?.served).toBeDefined()
})

test('a chosen count starts that many items', async () => {
  const user = userEvent.setup()
  const edit = vi.fn()
  render(<SittingSetup data={subject()} edit={edit} close={vi.fn()} />)

  const count = screen.getByRole('spinbutton', { name: 'Question count' })
  await user.clear(count)
  await user.type(count, '1')
  await user.click(screen.getByRole('button', { name: 'Start sitting' }))

  const next = edit.mock.calls[0]![0] as Subject
  expect(next.sitting?.itemIds).toHaveLength(1)
})

test('timing is optional, accepts a minute limit, and still starts with the clock hidden', async () => {
  const user = userEvent.setup()
  const edit = vi.fn()
  render(<SittingSetup data={subject()} edit={edit} close={vi.fn()} />)

  await user.click(screen.getByRole('radio', { name: 'Timed' }))
  const minutes = screen.getByLabelText('Time limit (minutes)')
  expect(minutes).toHaveValue(50)
  await user.clear(minutes)
  await user.type(minutes, '30')
  await user.click(screen.getByRole('button', { name: 'Start sitting' }))

  const next = edit.mock.calls[0]![0] as Subject
  expect(next.sitting).toMatchObject({
    status: 'active',
    clockVisible: false,
    timing: { mode: 'timed', minutes: 30 },
  })
})

test('requirements state the missing exam date, items and active sitting from the real gates', () => {
  const noDateEdit = vi.fn()
  const { unmount } = render(<SittingSetup data={subject({ exam: null })} edit={noDateEdit} close={vi.fn()} />)
  expect(screen.getByText('Set an exam date in the class contract before starting a sitting.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start sitting' })).toBeDisabled()
  unmount()

  const noItemsEdit = vi.fn()
  const second = render(<SittingSetup data={subject({ items: false })} edit={noItemsEdit} close={vi.fn()} />)
  expect(screen.getByText('A sitting needs at least one item.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start sitting' })).toBeDisabled()
  expect(noDateEdit).not.toHaveBeenCalled()
  expect(noItemsEdit).not.toHaveBeenCalled()
  second.unmount()

  const activeData = subject()
  const started = startSitting(activeData, clock(), { itemIds: subjectItems(activeData).map((item) => item.id) })
  expect(started.reason).toBeUndefined()
  render(<SittingSetup data={started.data} edit={vi.fn()} close={vi.fn()} />)
  expect(screen.getByText('A sitting is already in progress.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start sitting' })).toBeDisabled()
})

test('an invalid count or timed limit shows the actual requirement and keeps Start disabled', async () => {
  const user = userEvent.setup()
  render(<SittingSetup data={subject()} edit={vi.fn()} close={vi.fn()} />)

  const count = screen.getByRole('spinbutton', { name: 'Question count' })
  await user.clear(count)
  await user.type(count, '5')
  expect(screen.getByText('Not enough items for a sitting: found 2, need 5.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start sitting' })).toBeDisabled()

  await user.clear(count)
  await user.type(count, '2')
  await user.click(screen.getByRole('radio', { name: 'Timed' }))
  const minutes = screen.getByLabelText('Time limit (minutes)')
  await user.clear(minutes)
  await user.type(minutes, '0')
  expect(screen.getByText('A timed sitting needs a whole number of minutes from 1 to 600.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start sitting' })).toBeDisabled()
})

test('a refusal from startSitting is shown and leaves the form open without edit or close', async () => {
  const user = userEvent.setup()
  const base = subject()
  let reads = 0
  const flaky: Subject = {
    ...base,
    get threads() {
      reads += 1
      return reads === 1 ? base.threads : []
    },
  }
  const edit = vi.fn()
  const close = vi.fn()
  render(<SittingSetup data={flaky} edit={edit} close={close} />)

  await user.click(screen.getByRole('button', { name: 'Start sitting' }))

  expect(screen.getByRole('alert')).toHaveTextContent('A sitting needs at least one item.')
  expect(edit).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Start sitting' })).toBeVisible()
})

test('warns before replacing previous results and only replaces them after confirmation', async () => {
  const user = userEvent.setup()
  const data = withSubmittedSitting(subject())
  const edit = vi.fn()
  const close = vi.fn()
  render(<SittingSetup data={data} edit={edit} close={close} />)

  await user.click(screen.getByRole('button', { name: 'Start sitting' }))
  expect(edit).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
  let warning = screen.getByRole('alert')
  expect(warning).toHaveTextContent(/replaces the last sitting and its results/i)
  expect(warning).toHaveTextContent(/cannot be undone/i)

  await user.click(within(warning).getByRole('button', { name: 'Keep results' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Start sitting' })).toHaveFocus()
  expect(edit).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Start sitting' }))
  warning = screen.getByRole('alert')
  await user.click(within(warning).getByRole('button', { name: 'Replace results and start' }))

  expect(edit).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
  const next = edit.mock.calls[0]![0] as Subject
  expect(next.sitting?.status).toBe('active')
  expect(next.sitting?.id).not.toBe('old-sitting')
  expect(next.sitting?.clockVisible).toBe(false)
})

test('an incomplete previous sitting also asks before it is replaced', async () => {
  const user = userEvent.setup()
  const base = subject()
  const started = startSitting(base, clock('unfinished'), { itemIds: subjectItems(base).map((item) => item.id) })
  const abandoned = abandon(started.data, clock('abandon-clock')).data
  const edit = vi.fn()
  render(<SittingSetup data={abandoned} edit={edit} close={vi.fn()} />)

  await user.click(screen.getByRole('button', { name: 'Start sitting' }))
  const warning = screen.getByRole('alert')
  expect(warning).toHaveTextContent(/replaces the last sitting record/i)
  expect(edit).not.toHaveBeenCalled()
  await user.click(within(warning).getByRole('button', { name: 'Replace sitting and start' }))
  expect(edit).toHaveBeenCalledTimes(1)
})

test('Cancel closes without starting the sitting', async () => {
  const user = userEvent.setup()
  const edit = vi.fn()
  const close = vi.fn()
  render(<SittingSetup data={subject()} edit={edit} close={close} />)

  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(close).toHaveBeenCalledTimes(1)
  expect(edit).not.toHaveBeenCalled()
})

test('a reply that starts after opening setup blocks Start until it finishes', () => {
  const props = { data: subject(), edit: vi.fn(), close: vi.fn() }
  const view = render(<SittingSetup {...props} />)
  view.rerender(<SittingSetup {...props} busy />)
  expect(screen.getByRole('button', {name: 'Start sitting'})).toBeDisabled()
  expect(screen.getByText(/Wait for the current reply/)).toBeVisible()
  view.rerender(<SittingSetup {...props} busy={false} />)
  expect(screen.getByRole('button', {name: 'Start sitting'})).toBeEnabled()
})
