import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { createLesson, defaultDetails, snapshotLesson, restoreDraft, checkExport, exportReasons } from '../src/app'
import { Progress } from '../src/ui/Progress'
import interrupted from '../../../tests/fixtures/storage/interrupted.json'

function practice(hintsUsed: number) {
  const draft = restoreDraft(interrupted)
  draft.view = 'progress'
  delete draft.lesson.retry
  const answer = draft.lesson.submissions[0]!
  answer.checkpoint.hintsUsed = hintsUsed
  answer.assessment = {
    type: 'assess', version: 1, requestId: 'request-1', attemptId: 'attempt-1', competencyId: 'missed-wakeup',
    finding: 'construct-counterexample', rationale: 'The signal arrived too early.', nextPrompt: 'Try a new example.',
  }
  return draft
}

test('a new learner sees one starting move and can inspect milestones without submitting work', async () => {
  const user = userEvent.setup()
  const go = vi.fn()
  const draft = { ...defaultDetails(), lesson: snapshotLesson(createLesson()) }
  render(<Progress draft={draft} edit={vi.fn()} go={go} />)
  expect(screen.getByText('0 of 4 milestones')).toBeVisible()
  expect(screen.getByText('Not checked')).toBeVisible()
  const recall = screen.getByRole('button', { name: 'Recall, not earned' })
  recall.focus()
  await user.keyboard('{Enter}')
  expect(screen.getByText(/at least 24 hours/i)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Close milestone details' }))
  expect(recall).toHaveFocus()
  await user.keyboard('{Enter}{Escape}')
  expect(screen.queryByText(/at least 24 hours/i)).not.toBeInTheDocument()
  expect(go).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Start timeline' }))
  expect(go).toHaveBeenCalledWith('wake')
})

test('a first solo solve explains when the unseen challenge can earn Recall without locking it', () => {
  const draft = practice(0)
  draft.lesson.submissions[0]!.at = Date.now() - 60000
  render(<Progress draft={draft} edit={vi.fn()} go={vi.fn()} />)
  expect(screen.getByText(/For Recall, try it unaided after/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start photo export' })).toBeEnabled()
})

test('a hint earns explanation but never solo, and evidence is available on demand', async () => {
  const user = userEvent.setup()
  const draft = practice(1)
  const { rerender } = render(<Progress draft={draft} edit={vi.fn()} go={vi.fn()} />)
  expect(screen.getByText('1 of 4 milestones')).toBeVisible()
  expect(screen.getAllByText('With help')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Explain, earned' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Solo, not earned' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start photo export' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Mark reasoning uncertain' })).not.toBeInTheDocument()
  rerender(<Progress draft={draft} edit={vi.fn()} go={vi.fn()} page={{ from: 'progress', topic: 'wakeups' }} />)
  await user.click(screen.getByText('Answer history'))
  expect(screen.getByText('The signal arrived too early.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Mark reasoning uncertain' })).toBeVisible()
})

test('a different task earns transfer, not recall until a day later; corrections revise the map', () => {
  const draft = practice(0)
  const first = draft.lesson.submissions[0]!
  const task = { ...draft.challenge, reason: exportReasons.durable }
  task.order = ['read', 'read', 'set', 'signal', 'register', 'wait']
  draft.challenge.attempts = [checkExport(task, first.at + 1000)]
  const view = () => <Progress draft={draft} edit={vi.fn()} go={vi.fn()} />
  const { rerender } = render(view())
  expect(screen.getByText('3 of 4 milestones')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Apply, earned' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Recall, not earned' })).toBeVisible()
  draft.challenge.attempts[0]!.at += 86_400_000
  rerender(view())
  expect(screen.getByText('4 of 4 milestones')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Recall, earned' })).toBeVisible()
  draft.corrections['export-1'] = 'unclear'
  rerender(view())
  expect(screen.getByText('2 of 4 milestones')).toBeVisible()
  expect(screen.getByText(/fresh check/i)).toBeVisible()
})

test('the drawn path and list keep the same evidence labels and action', async () => {
  const draft = practice(1)
  const go = vi.fn()
  render(<Progress draft={draft} edit={vi.fn()} go={go} />)
  const map = screen.getByRole('list', { name: 'Learning path' })
  expect(map.querySelector('svg[data-connector]')).toHaveAttribute('aria-hidden', 'true')
  const label = screen.getByRole('button', { name: 'Open topic: Missed wake-ups' })
  expect(label).toHaveAccessibleDescription('With help')
  await userEvent.click(screen.getByRole('button', { name: 'List' }))
  expect(label).toHaveAccessibleDescription('With help')
  await userEvent.click(screen.getByRole('button', { name: 'Start photo export' }))
  expect(go).toHaveBeenCalledWith('export')
})
