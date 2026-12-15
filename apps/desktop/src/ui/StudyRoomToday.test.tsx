import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { closeModule, ensureWorkspace, newSubject, changeMain, localEntry } from '../app'
import {
  beat,
  blankWork,
  teacherModels,
  type BankEntry,
  type EvidenceRecord,
  type StudioPort,
  type Subject,
} from '../contracts'
import { StudyRoom } from './StudyRoom'
import { localDay } from './clock'

// The Today card in the room: an empty desk shows it, work on the desk only gets a line on
// Progress, /today never takes that work over, and one offer per session is shared with
// Progress.

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
const dayMs = 86_400_000

function journey(): NonNullable<Subject['journey']> {
  return {
    steps: [
      { id: 'first-order', topic: 'First-order linear', task: 'Solve a first-order linear equation', minutes: 12 },
      { id: 'logistic', topic: 'Logistic growth', task: 'Model logistic growth', minutes: 15 },
    ],
    next: 'first-order',
    reason: 'Work through the course in order.',
    accepted: 0,
    archived: [],
  }
}

function subject(over: Partial<Subject> = {}): Subject {
  return { ...newSubject('s1', 'Differential equations'), journey: journey(), ...over }
}

function confirmed(updatedAt: number): BankEntry {
  return {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: updatedAt,
    updatedAt,
  }
}

function slip(id: string, at: number, day: string, kind: EvidenceRecord['slip']): EvidenceRecord {
  return {
    id,
    thread: 'first',
    at,
    day,
    topicId: 'first-order',
    board: 0,
    step: 0,
    task: id.padStart(16, '0'),
    result: 'mismatch',
    keyed: true,
    help: none,
    slip: kind,
  }
}

// A Beat board on the desk, so the room opens with work and Today must stay out of its way.
function withBeat(): Subject {
  const tool = beat.parse({
    kind: 'beat',
    version: 1,
    title: 'Linear models',
    archetype: 'synthesis',
    stages: [
      {
        id: 'solve',
        label: 'Solve on paper',
        blocks: [
          { kind: 'explain', steps: [{ say: 'A residual is the observed value minus the fitted one.' }] },
          {
            kind: 'checkpoint',
            id: 'cp0',
            prompt: 'Find the residual for x = 2.',
            answerExpr: '1',
            why: 'Subtract the fitted value from the observed one.',
          },
        ],
      },
    ],
  })
  const changed = changeMain(subject(), {
    entries: [
      { ...localEntry(tool), topicId: 'first-order', work: { ...blankWork, beat: { stage: 0 } } },
    ],
    current: 0,
  })
  return changed
}

function room(data: Subject, revision = 0) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision })),
    save: saved,
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: teacher,
    teach: teacher,
    cancel: vi.fn(async () => {}),
  }
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data, revision }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
  return { saved, teacher, port }
}

test('an empty desk opens on Today, and Enter starts the lead without asking the teacher', async () => {
  const user = userEvent.setup()
  const { teacher } = room(subject({ bank: [confirmed(Date.now() - dayMs)] }))
  const card = await screen.findByRole('region', { name: 'Today' })
  const lead = await screen.findByRole('button', { name: /Review 1 item/ })
  await waitFor(() => expect(lead).toHaveFocus())
  expect(card).toBeVisible()
  await user.keyboard('{Enter}')
  // Reviews lead, so the Practice card takes the desk. Both are local.
  await waitFor(() => expect(document.querySelector('.practice')).not.toBeNull())
  expect(teacher).not.toHaveBeenCalled()
})

test('work on the desk keeps Today away, and /today names the same lead on Progress without taking the desk', async () => {
  const user = userEvent.setup()
  // A due entry leads, so the spec's own path (its line, then Enter) is local and observable.
  const { teacher } = room({ ...withBeat(), bank: [confirmed(Date.now() - dayMs)] })
  await waitFor(() => expect(document.querySelector('.desk-stage')).not.toBeNull())
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()

  // /today over work on the desk lands on Progress, on the line that names the same lead.
  const draft = screen.getByLabelText('Ask the teacher')
  await user.click(draft)
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  const line = await screen.findByText(/^Today:/)
  expect(line.parentElement!.textContent).toContain('Review 1 item')
  const lead = screen.getByRole('button', { name: 'Review 1 item' })
  await waitFor(() => expect(lead).toHaveFocus())
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()

  // The desk's own work was never replaced: Learn still shows the Beat, not the card.
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await waitFor(() => expect(document.querySelector('.desk-stage')).not.toBeNull())
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()

  // The line's button starts the lead: reviews are local, so the teacher is never asked.
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await user.click(await screen.findByRole('button', { name: 'Review 1 item' }))
  await waitFor(() => expect(document.querySelector('.practice')).not.toBeNull())
  expect(teacher).not.toHaveBeenCalled()
})

test('a mid-way Beat leads over a due review, and Continue reopens the Beat instead of review', async () => {
  const user = userEvent.setup()
  const base = withBeat()
  const entry = base.threads[0]!.entries[0]!
  const started = changeMain(base, {
    entries: [{ ...entry, work: { ...entry.work, beat: { stage: 0, inputs: { '0:1': '1' } } } }],
    current: 0,
  })
  const data: Subject = {
    ...started,
    workspace: ensureWorkspace(started),
    bank: [confirmed(Date.now() - dayMs)],
  }
  const { teacher } = room(data)
  await waitFor(() => expect(document.querySelector('.desk-stage')).not.toBeNull())
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()

  const draft = screen.getByLabelText('Ask the teacher')
  await user.click(draft)
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  const line = await screen.findByText(/^Today:/)
  expect(line.parentElement!.textContent).toContain('Continue: First-order linear')
  expect(line.parentElement!.textContent).not.toContain('Review 1 item')
  const lead = screen.getByRole('button', { name: 'Continue: First-order linear' })
  await waitFor(() => expect(lead).toHaveFocus())
  await user.click(lead)
  await waitFor(() => expect(document.querySelector('.beat-view')).not.toBeNull())
  expect(document.querySelector('.practice')).toBeNull()
  expect(teacher).not.toHaveBeenCalled()
})

test('/today opens the card on an empty desk and Escape dismisses it for the visit', async () => {
  const user = userEvent.setup()
  const { teacher, port } = room(subject())
  // Opening a subject with an empty desk shows Today by itself.
  const first = await screen.findByRole('region', { name: 'Today' })
  await waitFor(() => expect(within(first).getByRole('button', { name: /First-order linear/ })).toHaveFocus())
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())

  // /today opens it again on purpose, from the composer.
  const draft = screen.getByLabelText('Ask the teacher')
  await user.click(draft)
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(card).toBeVisible()
  // The composer was emptied by the command, so the lead takes focus back: Enter starts it.
  const lead = within(card).getByRole('button', { name: /First-order linear/ })
  await waitFor(() => expect(lead).toHaveFocus())
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  // Opening, dismissing and typing a command are all local: no save, no teacher request.
  expect(teacher).not.toHaveBeenCalled()
  expect(port.preview).not.toHaveBeenCalled()
})

test('/today with an empty composer focuses the lead, and Enter starts it', async () => {
  const user = userEvent.setup()
  const { teacher } = room(subject({ bank: [confirmed(Date.now() - dayMs)] }))
  await screen.findByRole('region', { name: 'Today' })
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())

  await user.click(screen.getByLabelText('Ask the teacher'))
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  const lead = await screen.findByRole('button', { name: /Review 1 item/ })
  await waitFor(() => expect(lead).toHaveFocus())
  await user.keyboard('{Enter}')
  await waitFor(() => expect(document.querySelector('.practice')).not.toBeNull())
  expect(teacher).not.toHaveBeenCalled()
})

test('typing in the composer keeps Today standing, and sending dismisses it', async () => {
  const user = userEvent.setup()
  // A subject already saved once, so sending the message can reach the teacher.
  const { teacher } = room(subject(), 1)
  const card = await screen.findByRole('region', { name: 'Today' })
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('Why does a repeated root change the form?')
  // A half-written message is not work on the desk, so the card does not vanish mid-sentence.
  expect(card).toBeVisible()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(teacher).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
})

test('choosing a /f bank match dismisses Today on an empty desk', async () => {
  const user = userEvent.setup()
  const { teacher } = room({ ...subject(), bank: [confirmed(Date.now())] })
  await screen.findByRole('region', { name: 'Today' })
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('/f mse')
  expect(screen.getByRole('listbox', { name: 'Bank matches' })).toBeVisible()
  await user.keyboard('{Enter}')
  const answer = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(answer).getByText('MSE = SSE / (n - p)')).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(teacher).not.toHaveBeenCalled()
})

test('reopening Today over a saved draft keeps the composer, and Enter sends that draft', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...subject(),
    threads: subject().threads.map((thread) => ({ ...thread, draft: 'What is a repeated root?' })),
  }
  // A subject already saved once, so sending the draft can reach the teacher.
  const { teacher } = room(data, 1)
  // A draft is work in progress: Today does not open itself over it.
  const composer = await screen.findByLabelText('Ask the teacher')
  await waitFor(() => expect(composer).toHaveValue('What is a repeated root?'))
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()

  // ⌘K still reaches the card, and the saved draft keeps focus: Enter sends it instead.
  await user.click(composer)
  await user.keyboard('{Meta>}k{/Meta}')
  await screen.findByRole('dialog', { name: 'Commands' })
  await user.keyboard('today')
  await user.keyboard('{Enter}')
  const card = await screen.findByRole('region', { name: 'Today' })
  await waitFor(() => expect(composer).toHaveFocus())
  expect(within(card).getByRole('button', { name: /First-order linear/ })).not.toHaveFocus()

  await user.keyboard('{Enter}')
  await waitFor(() => expect(teacher).toHaveBeenCalled())
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
})

test('a board with no card open still counts as work: no Today card, and the offer stays unspent', async () => {
  const user = userEvent.setup()
  const at = Date.now()
  const day = (offset: number) => localDay(new Date(at - offset * dayMs))
  // An entry with a tool but no module left on the desk, as after deleting the card.
  const data: Subject = {
    ...withBeat(),
    workspace: { modules: [] },
    evidence: [
      slip('1', at - 3 * dayMs, day(3), 'sign'),
      slip('2', at - 2 * dayMs, day(2), 'sign'),
      slip('3', at - 1 * dayMs, day(1), 'sign'),
    ],
  }
  room(data)
  await waitFor(() => expect(screen.getByLabelText('Ask the teacher')).toBeVisible())
  // The entry's own board is work, so Today never stands on it.
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
  // And a card that never rendered cannot spend this session's one offer: Progress still has it.
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  expect(await screen.findByText(/sign flips/)).toBeVisible()
  expect(document.querySelector('.overview-draft')).not.toBeNull()
})

test('a card closed into the tray still keeps its desk, and the teacher bubble is not suppressed', async () => {
  const at = Date.now()
  const day = (offset: number) => localDay(new Date(at - offset * dayMs))
  const base = withBeat()
  const ws = ensureWorkspace(base)
  const closed = closeModule({ ...base, workspace: ws }, ws.modules[0]!.id)
  const data: Subject = {
    ...closed,
    evidence: [
      {
        id: 'helped',
        thread: 'first',
        at: at - dayMs,
        day: day(1),
        topicId: 'first-order',
        board: 0,
        step: 0,
        task: 'a'.repeat(16),
        result: 'match',
        keyed: true,
        help: { hint: 1, walkthrough: false, visual: false, revealed: false },
      },
    ],
  }
  room(data)
  // The tray still holds the learner's work, so Today does not take the desk.
  await waitFor(() => expect(document.querySelector('.desk-stage')).not.toBeNull())
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
  // The bubble that Today would have hidden is the room's own nudge, not a card.
  expect(await screen.findByText(/Last time this took a hint/)).toBeVisible()
})

test('an Ask lead renders, and Escape dismisses it, without writing anything or asking the teacher', async () => {
  const user = userEvent.setup()
  const answered: EvidenceRecord[] = ['first-order', 'logistic'].map((topicId, index) => ({
    id: 'done-' + index,
    thread: 'first',
    at: 1 + index,
    day: '2026-12-10',
    topicId,
    board: 0,
    step: 0,
    task: ('done' + index).padStart(16, '0'),
    result: 'match',
    keyed: true,
    help: none,
  }))
  const { teacher, saved } = room(subject({ evidence: answered }))
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(within(card).getByRole('button', { name: /Ask for something new/ })).toHaveFocus()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(teacher).not.toHaveBeenCalled()
  expect(saved).not.toHaveBeenCalled()
})

test('Escape with the palette open closes the palette and leaves Today standing', async () => {
  const user = userEvent.setup()
  room(subject())
  const card = await screen.findByRole('region', { name: 'Today' })
  await user.keyboard('{Meta>}k{/Meta}')
  expect(await screen.findByRole('dialog', { name: 'Commands' })).toBeVisible()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(card).toBeVisible()
})

test('Escape inside a dialog closes the dialog, never the Today card', async () => {
  const user = userEvent.setup()
  room(subject())
  const card = await screen.findByRole('region', { name: 'Today' })
  await user.keyboard('{Meta>},{/Meta}')
  expect(await screen.findByRole('dialog', { name: 'Subject settings' })).toBeVisible()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(card).toBeVisible()
})

test('one offer per session is shared by Today and Progress', async () => {
  const user = userEvent.setup()
  const at = Date.now()
  const day = (offset: number) => localDay(new Date(at - offset * dayMs))
  const data = subject({
    evidence: [
      // The sign class is the newer of the two, so it is this session's offer.
      slip('1', at - 9 * dayMs, day(9), 'unit'),
      slip('2', at - 8 * dayMs, day(8), 'unit'),
      slip('3', at - 7 * dayMs, day(7), 'unit'),
      slip('4', at - 3 * dayMs, day(3), 'sign'),
      slip('5', at - 2 * dayMs, day(2), 'sign'),
      slip('6', at - 1 * dayMs, day(1), 'sign'),
    ],
  })
  const { saved } = room(data)
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(card.querySelector('.today-offer')!.textContent).toContain('sign flips')
  await user.click(within(card).getByText('Other options'))
  await user.click(within(card).getByRole('button', { name: 'Not now' }))
  await waitFor(() => expect(card.querySelector('.today-offer')).toBeNull())
  // The unit class is still eligible, but this session's one offer was the sign draft.
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await waitFor(() => expect(document.querySelector('.overview-draft')).toBeNull())
  expect(screen.queryByText(/^Suggested:/)).not.toBeInTheDocument()
  // "Not now" is the slips feature's own dismissal, saved like any other subject edit.
  await waitFor(() =>
    expect(saved.mock.calls.at(-1)?.[0].slipDismissals).toEqual([
      expect.objectContaining({ slip: 'sign', until: 'new-slip', count: 3 }),
    ]),
  )
})
