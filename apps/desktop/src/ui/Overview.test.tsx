import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { newSubject } from '../app'
import type { EvidenceRecord, Subject } from '../contracts'
import { Overview } from './Overview'

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

function record(id: string, task: string, at: number, slip: EvidenceRecord['slip'], day: string): EvidenceRecord {
  return {
    id,
    thread: 'first',
    at,
    day,
    topicId: 'slope',
    board: 0,
    step: 0,
    task,
    result: 'mismatch',
    keyed: true,
    help: none,
    slip,
  }
}

function withSlips(...slips: EvidenceRecord[]): Subject {
  return { ...newSubject('s1', 'Statistics'), evidence: slips }
}

function repeated(slip: EvidenceRecord['slip'], prefix: string, at = 0): EvidenceRecord[] {
  return ['2026-12-01', '2026-12-02', '2026-12-03'].map((day, index) =>
    record(prefix + index, '00000000000000' + prefix + index, at + index + 1, slip, day),
  )
}

test('Progress shows one suggested watch-for line at a time and keeps it', async () => {
  const data = withSlips(
    ...repeated('sign', '1'),
    ...repeated('unit', '2').map((item) => ({ ...item, at: item.at + 20 })),
  )
  const keepDraft = vi.fn()
  const { container } = render(
    <Overview data={data} edit={vi.fn()} go={vi.fn()} openParked={vi.fn()} keepDraft={keepDraft} />,
  )
  expect(container.querySelectorAll('.overview-draft')).toHaveLength(1)
  expect(container.querySelector('.overview-draft')!.textContent).toContain('Suggested:')
  expect(container.querySelector('.overview-draft')!.textContent).toContain('3 times:')
  await userEvent.click(screen.getByRole('button', { name: 'Keep' }))
  expect(keepDraft).toHaveBeenCalledTimes(1)
})

test('"Not now" stores a dismissal on the subject', async () => {
  const edit = vi.fn()
  render(<Overview data={withSlips(...repeated('sign', '1'))} edit={edit} go={vi.fn()} openParked={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
  const edited = edit.mock.calls[0]![0] as Subject
  expect(edited.slipDismissals).toEqual([{ slip: 'sign', until: 'new-slip', count: 3 }])
})

test('/errors opens the mistake ledger inside Progress', () => {
  render(
    <Overview
      data={withSlips(...repeated('sign', '1'))}
      edit={vi.fn()}
      go={vi.fn()}
      openParked={vi.fn()}
      focus={{ kind: 'ledger', nonce: 1 }}
    />,
  )
  const ledger = screen.getByRole('region', { name: 'Mistake ledger' })
  expect(within(ledger).getByText(/Sign flipped/)).toBeInTheDocument()
})
