import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { parseVisualCheckContent } from '../src/ui/visualCheckLogic'
import { VisualSittingLab } from '../src/ui/VisualSittingLab'
import type { ExampleLab as VisualCheckLab } from '../src/ui/exampleLab'

type SittingMode =
  | 'contract'
  | 'takeover'
  | 'questions'
  | 'gates'
  | 'boundary'
  | 'mixed'
  | 'setup'
  | 'review'
  | 'practice'

const sittingLab = (mode: SittingMode) => ({ kind: 'sitting', mode }) satisfies VisualCheckLab

test('the content parser accepts the new sitting lab modes', () => {
  for (const mode of ['setup', 'review', 'practice'] as const) {
    const load = parseVisualCheckContent({
      version: 'test',
      title: 'Test',
      intro: 'Test run.',
      checks: [
        { id: mode, rev: 1, area: 'Sitting', tag: 'new', title: mode, why: 'w', when: 'w', steps: ['s'], expect: ['e'], example: sittingLab(mode) },
      ],
    })
    expect(load.ok).toBe(true)
    if (!load.ok) continue
    expect(load.content.checks[0]?.example).toMatchObject({ kind: 'sitting', mode })
  }
})

test('a lab that is not a sitting renders nothing', () => {
  const { container } = render(
    <VisualSittingLab lab={{ kind: 'bank', mode: 'keep' }} />,
  )
  expect(container).toBeEmptyDOMElement()
})

test('every sitting lab is labelled as a local simulation', () => {
  render(<VisualSittingLab lab={sittingLab('questions')} />)
  expect(screen.getByRole('region', { name: 'Sitting lab' })).toHaveAttribute(
    'data-lab-mode',
    'questions',
  )
  expect(screen.getByText(/Simulation/)).toBeVisible()
  expect(screen.getByText(/no live calls/i)).toBeVisible()
})

test('the contract lab refuses an impossible exam date and keeps the old one', async () => {
  const user = userEvent.setup()
  render(<VisualSittingLab lab={sittingLab('contract')} />)

  expect(screen.getByText('Current exam date: none')).toBeVisible()
  expect(screen.getByText(/3 significant figures/)).toBeVisible()

  await user.type(screen.getByLabelText('Exam date'), '2026-02-30')
  await user.click(screen.getByRole('button', { name: 'Save exam date' }))

  expect(screen.getByRole('alert')).toHaveTextContent('Use a real date like 2026-12-20.')
  expect(screen.getByText('Current exam date: none')).toBeVisible()
  // The refusal kept the other contract fields untouched.
  expect(screen.getByText(/3 significant figures/)).toBeVisible()

  await user.clear(screen.getByLabelText('Exam date'))
  await user.type(screen.getByLabelText('Exam date'), '2026-12-20')
  await user.click(screen.getByRole('button', { name: 'Save exam date' }))

  expect(screen.getByText('Current exam date: 2026-12-20')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('the contract lab uses the shared exam date picker', async () => {
  const user = userEvent.setup()
  render(<VisualSittingLab lab={sittingLab('contract')} />)

  await user.type(screen.getByLabelText('Exam date'), '2026-12-20')
  await user.click(screen.getByRole('button', { name: 'Save exam date' }))
  expect(screen.getByText('Current exam date: 2026-12-20')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Open calendar' }))
  expect(screen.getByRole('dialog', { name: 'Choose exam date' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: '18 December 2026' }))
  expect(screen.getByLabelText('Exam date')).toHaveValue('2026-12-18')
  await user.click(screen.getByRole('button', { name: 'Save exam date' }))
  expect(screen.getByText('Current exam date: 2026-12-18')).toBeVisible()
})

test('the takeover lab replaces the simulated desk while a sitting runs, then returns it', async () => {
  const user = userEvent.setup()
  render(<VisualSittingLab lab={sittingLab('takeover')} />)

  expect(screen.getByLabelText('Simulated desk')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Start sitting' }))

  expect(screen.getByRole('heading', { name: 'Exam sitting' })).toBeVisible()
  expect(screen.queryByLabelText('Simulated desk')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Submit' }))
  const dialog = await screen.findByRole('dialog', { name: 'Submit the sitting?' })
  await user.click(within(dialog).getByRole('button', { name: 'Submit sitting' }))

  expect(screen.getByLabelText('Simulated desk')).toBeVisible()
  expect(screen.getByText('Last sitting: submitted')).toBeVisible()
})

test('the questions lab answers, flags and shows the clock through the real sitting logic', async () => {
  const user = userEvent.setup()
  render(<VisualSittingLab lab={sittingLab('questions')} />)

  const first = screen.getByLabelText('Answer question 1')
  await user.type(first, '5')
  expect(first).toHaveValue('5')

  // The real question surface shows one question at a time; navigate to flag the second.
  await user.click(screen.getByRole('button', { name: 'Question 2' }))
  await user.click(screen.getByRole('checkbox', { name: 'Flag question 2' }))
  expect(screen.getByRole('checkbox', { name: 'Flag question 2' })).toBeChecked()

  // The clock is hidden until asked for, then shows a timer.
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Show clock' }))
  expect(screen.getByRole('timer')).toHaveTextContent(/Time remaining/)
  expect(screen.getByRole('timer')).toHaveTextContent(/Elapsed/)

  await user.click(screen.getByRole('button', { name: 'Submit' }))
  const dialog = await screen.findByRole('dialog', { name: 'Submit the sitting?' })
  await user.click(within(dialog).getByRole('button', { name: 'Submit sitting' }))

  expect(screen.getByText('Sitting submitted.')).toBeVisible()
  expect(screen.getByText(/1 of 2 answered/)).toBeVisible()
})

test('the questions lab starts timed with the clock hidden, then ticks once shown', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-15T09:00:00Z'))
  try {
    render(<VisualSittingLab lab={sittingLab('questions')} />)

    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show clock' }))
    expect(screen.getByRole('timer')).toHaveTextContent('Time remaining 5:00')
    expect(screen.getByRole('timer')).toHaveTextContent('Elapsed 0:00')

    act(() => {
      vi.advanceTimersByTime(3000)
    })

    expect(screen.getByRole('timer')).toHaveTextContent('Time remaining 4:57')
    expect(screen.getByRole('timer')).toHaveTextContent('Elapsed 0:03')

    fireEvent.click(screen.getByRole('button', { name: 'Hide clock' }))
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

test('the gates lab reads its refusals from the real sitting gate', async () => {
  const user = userEvent.setup()
  render(<VisualSittingLab lab={sittingLab('gates')} />)

  const help = screen.getByRole('list', { name: 'Help paths' })
  expect(
    within(help).getByText('Hints are off during a sitting. Finish or abandon the sitting first.'),
  ).toBeVisible()
  expect(within(help).getByText('Chat is off until you submit the sitting.')).toBeVisible()
  expect(within(help).getByText('Your bank cannot change during a sitting.')).toBeVisible()

  // Only an entry on the saved exam sheet can be looked up.
  await user.click(screen.getByRole('button', { name: 'Look up Simulated sheet definition' }))
  expect(screen.getByText('A simulated definition kept on the exam sheet.')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Look up Simulated off-sheet definition' }))
  expect(
    screen.getByText('During a sitting you can only look up entries on your exam sheet.'),
  ).toBeVisible()

  // Settings still opens while the sitting runs.
  await user.click(screen.getByRole('button', { name: 'Open Settings' }))
  expect(await screen.findByRole('dialog', { name: 'Subject settings' })).toBeVisible()
})

test('the boundary lab keeps Abandon reachable when the sitting surface fails', async () => {
  const user = userEvent.setup()
  render(<VisualSittingLab lab={sittingLab('boundary')} />)

  await user.click(screen.getByRole('checkbox', { name: 'Simulate a sitting surface failure' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'The sitting couldn’t open. Your work is kept in this window.',
  )

  await user.click(screen.getByRole('button', { name: 'Abandon' }))
  const dialog = await screen.findByRole('dialog', { name: 'Abandon the sitting?' })
  await user.click(within(dialog).getByRole('button', { name: 'Abandon sitting' }))

  expect(screen.getByText('Sitting abandoned. Your work is kept.')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('the mixed lab builds an interleaved set and is off during a sitting', async () => {
  const user = userEvent.setup()
  const { container } = render(<VisualSittingLab lab={sittingLab('mixed')} />)

  await user.click(screen.getByRole('button', { name: 'Build mixed set' }))
  expect(screen.getByText('8 items from at least three topics.')).toBeVisible()

  const list = screen.getByRole('list', { name: 'Mixed set items' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(8)

  const topics = [...container.querySelectorAll<HTMLElement>('[data-topic]')].map(
    (node) => node.dataset.topic,
  )
  expect(new Set(topics).size).toBeGreaterThanOrEqual(3)
  for (let i = 1; i < topics.length; i += 1) expect(topics[i]).not.toBe(topics[i - 1])

  // Tables and unverified entries never join a mixed set.
  expect(within(list).queryByText(/Simulated table/)).not.toBeInTheDocument()
  expect(within(list).queryByText(/Simulated unverified/)).not.toBeInTheDocument()

  await user.click(screen.getByRole('checkbox', { name: 'Pretend a sitting is in progress' }))
  expect(screen.getByText('Mixed practice is off during a sitting.')).toBeVisible()
})

test('the setup lab seeds a usable sitting setup, starts a sitting and returns to the desk', async () => {
  const user = userEvent.setup()
  render(<VisualSittingLab lab={sittingLab('setup')} />)

  expect(screen.getByRole('region', { name: 'Sitting setup' })).toBeVisible()
  const requirements = screen.getByRole('list', { name: 'Sitting requirements' })
  expect(requirements).toHaveTextContent('set for 2026-12-20')
  expect(requirements).toHaveTextContent('4 items ready')

  // Cancel lands on the simulated desk, and setup can be reopened.
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByLabelText('Simulated desk')).toHaveTextContent('sitting setup closed')
  await user.click(screen.getByRole('button', { name: 'Open sitting setup' }))
  expect(screen.getByRole('region', { name: 'Sitting setup' })).toBeVisible()

  // Starting moves through the real setup control into the real sitting surface.
  await user.click(screen.getByRole('button', { name: 'Start sitting' }))
  expect(screen.getByRole('heading', { name: 'Exam sitting' })).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Sitting setup' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Submit' }))
  const dialog = await screen.findByRole('dialog', { name: 'Submit the sitting?' })
  await user.click(within(dialog).getByRole('button', { name: 'Submit sitting' }))

  expect(screen.getByLabelText('Simulated desk')).toHaveTextContent('last sitting submitted')
  await user.click(screen.getByRole('button', { name: 'Open sitting setup' }))
  expect(screen.getByRole('region', { name: 'Sitting setup' })).toBeVisible()
})

test('the review lab seeds a flagged miss and all three review stages stay editable', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<VisualSittingLab lab={sittingLab('review')} />)

  expect(screen.getByRole('heading', { name: 'Sitting review' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Blind review' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Tag misses' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Wrapper' })).toBeVisible()

  const blind = screen.getByLabelText('Blind answer for question 1')
  expect(blind).toHaveValue('')
  await user.type(blind, '5')
  await user.click(screen.getByRole('button', { name: 'Save blind answer' }))
  expect(screen.getByText(/Blind answer saved/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Compare with the key' }))
  expect(screen.getByLabelText('Comparison for question 1')).toHaveTextContent('You improved')
  expect(screen.getByLabelText('Comparison for question 1')).toHaveTextContent('5')

  const misses = screen.getByRole('heading', { name: 'Tag misses' }).closest('section')!
  await user.click(within(misses).getByRole('radio', { name: 'Misread the question' }))
  expect(screen.getByText('Miss tagged: Misread the question.')).toBeVisible()

  const wrapper = screen.getByRole('heading', { name: 'Wrapper' }).closest('section')!
  await user.click(within(wrapper).getByRole('radio', { name: 'I ran out of time' }))
  await user.click(within(wrapper).getByRole('radio', { name: 'Timing' }))
  await user.click(within(wrapper).getByRole('radio', { name: 'Tomorrow' }))
  await user.click(within(wrapper).getByRole('button', { name: 'Save wrapper' }))
  expect(screen.getByText('Timed practice is suggested.')).toBeVisible()
  expect(screen.getByText('Focus:')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.getByLabelText('Simulated desk')).toHaveTextContent('sitting review closed')
  await user.click(screen.getByRole('button', { name: 'Open sitting review' }))
  expect(screen.getByLabelText('Blind answer for question 1')).toHaveValue('5')

  // Remounting the lab resets the seeded example.
  unmount()
  render(<VisualSittingLab lab={sittingLab('review')} />)
  expect(screen.getByLabelText('Blind answer for question 1')).toHaveValue('')
})

test('the practice lab seeds a mixed set with hidden topics and records a method mix-up', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<VisualSittingLab lab={sittingLab('practice')} />)

  expect(screen.getByRole('heading', { name: 'Mixed practice' })).toBeVisible()
  expect(screen.getByText('Item 1 of 8')).toBeVisible()
  const stem = screen.getByRole('heading', { level: 3 }).textContent ?? ''
  expect(stem).not.toMatch(/algebra|calculus|geometry|statistics/i)

  const choice = stem.includes('derivative') || stem.includes('integrate')
    ? 'algebra'
    : stem.includes('rectangle') || stem.includes('triangle')
      ? 'statistics'
      : stem.includes('mean') || stem.includes('median') || stem.includes('range')
        ? 'algebra'
        : 'calculus'
  const methods = screen.getByRole('group', { name: 'Choose the method' })
  await user.click(within(methods).getByRole('button', { name: choice }))
  const notice = screen.getByText(/Method mix-up logged/)
  expect(notice).toBeVisible()
  const correct = notice.textContent!.match(/this one uses (\w+)/i)![1]!
  await user.click(within(methods).getByRole('button', {name:correct}))
  expect(screen.queryByText(/Choose another method/)).toBeNull()

  const answer = screen.getByLabelText('Final answer')
  await user.type(answer, '0')
  await user.click(screen.getByRole('button', { name: 'Check' }))
  expect(screen.getByRole('button', { name: 'Next' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('Item 2 of 8')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.getByLabelText('Simulated desk')).toHaveTextContent('mixed practice closed')
  await user.click(screen.getByRole('button', { name: 'Open mixed practice' }))
  expect(screen.getByText('Item 1 of 8')).toBeVisible()
  expect(screen.getByRole('group', { name: 'Choose the method' })).toBeVisible()

  unmount()
  render(<VisualSittingLab lab={sittingLab('practice')} />)
  expect(screen.getByText('Item 1 of 8')).toBeVisible()
})
