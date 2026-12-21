import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { newSubject } from '../app'
import type { EvidenceRecord, Subject } from '../contracts'
import { Overview, type DraftOffer } from './Overview'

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

// The room's session state: one draft offer, then none.
function Session({ start }: { start: Subject }) {
  const [live, setLive] = useState(start)
  const [offered, setOffered] = useState<DraftOffer['slip']>()
  return (
    <Overview
      data={live}
      edit={(patch) => setLive((current) => ({ ...current, ...patch }))}
      go={vi.fn()}
      openParked={vi.fn()}
      draftOffer={{ slip: offered, offer: (slip) => setOffered((seen) => seen ?? slip) }}
    />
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

test('one draft renders, and "Not now" offers no second class in the same session', async () => {
  const data = withSlips(
    ...repeated('sign', '1'),
    ...repeated('unit', '2').map((item) => ({ ...item, at: item.at + 20 })),
  )
  const { container } = render(<Session start={data} />)
  expect(container.querySelectorAll('.overview-draft')).toHaveLength(1)
  expect(container.querySelectorAll('.overview-draft')[0]!.textContent).toContain('Suggested:')
  await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
  // The sign draft is answered; the unit class is eligible but was not this session's offer.
  expect(container.querySelectorAll('.overview-draft')).toHaveLength(0)
  expect(screen.queryByText(/^Suggested:/)).not.toBeInTheDocument()
})

test('"Not now" stores a dismissal on the subject, with the attempt it had seen', async () => {
  const edit = vi.fn()
  render(<Overview data={withSlips(...repeated('sign', '1'))} edit={edit} go={vi.fn()} openParked={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
  const edited = edit.mock.calls[0]![0] as Subject
  expect(edited.slipDismissals).toEqual([{ slip: 'sign', until: 'new-slip', count: 3, last: { id: '12', at: 3 } }])
})

test('/errors opens the mistake ledger inside Progress', async () => {
  render(
    <Overview
      data={withSlips(...repeated('sign', '1'))}
      edit={vi.fn()}
      go={vi.fn()}
      openParked={vi.fn()}
      focus={{ kind: 'ledger', nonce: 1 }}
    />,
  )
  // The ledger is fetched on /errors, so its section arrives a tick after the command.
  const ledger = await screen.findByRole('region', { name: 'Mistake ledger' })
  expect(within(ledger).getByText(/Sign flipped/)).toBeInTheDocument()
  // Each attempt's day carries the room's shared time hook, with the separator inside it, so
  // clock off hides the day and leaves only "step 1" rather than a dangling dot.
  const days = [...ledger.querySelectorAll('[data-time]')]
  expect(days).toHaveLength(3)
  for (const day of days) expect(day.textContent).toMatch(/^\w+ · $/)
})

test('/watch brings the watch section into view; /errors scrolls the ledger instead', async () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll as unknown as typeof Element.prototype.scrollIntoView
  try {
    const first = render(
      <Overview
        data={withSlips(...repeated('sign', '1'))}
        edit={vi.fn()}
        go={vi.fn()}
        openParked={vi.fn()}
        focus={{ kind: 'watch', nonce: 1 }}
      />,
    )
    expect(scroll).toHaveBeenCalledTimes(1)
    const watch = scroll.mock.instances[0] as Element
    expect(watch.textContent).toContain('Watch for')
    first.unmount()
    scroll.mockClear()
    render(
      <Overview
        data={withSlips(...repeated('sign', '1'))}
        edit={vi.fn()}
        go={vi.fn()}
        openParked={vi.fn()}
        focus={{ kind: 'ledger', nonce: 1 }}
      />,
    )
    // The ledger's chunk arrives after the command; it scrolls itself into view on mount.
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1))
    expect((scroll.mock.instances[0] as Element).getAttribute('aria-label')).toBe('Mistake ledger')
  } finally {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  }
})

test('Keep is disabled with a reason when Watch for already holds twelve notes', () => {
  const notes = Array.from({ length: 12 }, (_, i) => ({
    id: 'n' + i,
    text: 'Watch for: note ' + i,
    evidence: ['e0'],
    status: 'active' as const,
  }))
  render(
    <Overview
      data={{ ...withSlips(...repeated('sign', '1')), struggles: notes }}
      edit={vi.fn()}
      go={vi.fn()}
      openParked={vi.fn()}
      keepDraft={vi.fn()}
    />,
  )
  const keep = screen.getByRole('button', { name: 'Keep' })
  expect(keep).toBeDisabled()
  expect(keep.getAttribute('title')).toMatch(/12 notes/)
})
