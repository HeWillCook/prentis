import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { Checkpoint } from '../src/app'
import { PracticeMode, PracticeSession } from '../src/ui/Practice'

function session(onSitting?: () => void) {
  return (
    <PracticeSession
      scope="scope"
      provider="provider"
      materials=""
      busy={false}
      send={async (_request: Checkpoint) => undefined}
      stop={() => {}}
    >
      <PracticeMode onSitting={onSitting} />
    </PracticeSession>
  )
}

test('without an exam-date launcher the mode select keeps only Guided, Independent and Explore', async () => {
  const user = userEvent.setup()
  render(session())
  const select = screen.getByLabelText('Practice mode') as HTMLSelectElement
  expect(Array.from(select.options, (option) => option.value)).toEqual(['Guided', 'Independent', 'Explore'])

  await user.selectOptions(select, 'Independent')
  expect(select.value).toBe('Independent')
  await user.selectOptions(select, 'Explore')
  expect(select.value).toBe('Explore')
})

test('choosing Sitting launches setup and never persists it as the practice mode', async () => {
  const user = userEvent.setup()
  const onSitting = vi.fn()
  render(session(onSitting))
  const select = screen.getByLabelText('Practice mode') as HTMLSelectElement
  expect(Array.from(select.options, (option) => option.value)).toEqual([
    'Guided',
    'Independent',
    'Explore',
    'Sitting',
  ])
  expect(select.value).toBe('Guided')

  await user.selectOptions(select, 'Sitting')
  expect(onSitting).toHaveBeenCalledTimes(1)
  expect(select.value).toBe('Guided')

  await user.selectOptions(select, 'Independent')
  expect(select.value).toBe('Independent')
  expect(onSitting).toHaveBeenCalledTimes(1)
})
