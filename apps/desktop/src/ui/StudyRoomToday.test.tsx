import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeEach, expect, test, vi } from 'vitest'
import {
  changeMain,
  closeModule,
  ensureWorkspace,
  loadToday,
  localEntry,
  minimizeModule,
  newSubject,
  openModule,
  pathLevels,
  updateModuleWork,
} from '../app'
import type { BeatWork } from '../contracts'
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

vi.mock('../app', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../app')>()
  return { ...actual, loadToday: vi.fn(actual.loadToday) }
})

// The Today card in the room: no open card shows the full card on the desk, open cards show
// the slim bar above the desk without taking focus, /today focuses the lead, and one offer
// per session is shared with Progress.

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

beforeEach(() => {
  vi.mocked(loadToday).mockClear()
})

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
const dayMs = 86_400_000

function expectNoEvidenceChange(data: Subject, saved: ReturnType<typeof vi.fn>) {
  for (const call of saved.mock.calls) {
    const after = call[0] as Subject
    expect(after.evidence).toBe(data.evidence)
    expect(after.keyDisputes).toBe(data.keyDisputes)
    expect([...pathLevels(after, Date.now())]).toEqual([...pathLevels(data, Date.now())])
  }
}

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

function beatTool(title = 'Linear models') {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title,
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
}

// A Beat board on the desk, so the room opens with work and Today must stay out of its way.
function withBeat(): Subject {
  const changed = changeMain(subject(), {
    entries: [
      { ...localEntry(beatTool()), topicId: 'first-order', work: { ...blankWork, beat: { stage: 0 } } },
    ],
    current: 0,
  })
  return changed
}

// Two unfinished Beats in one workspace: A for the first-order step, B for logistic growth.
function twoBeats(workA: BeatWork, workB: BeatWork): Subject {
  const changed = changeMain(subject(), {
    entries: [
      { ...localEntry(beatTool('Linear models A')), topicId: 'first-order', work: { ...blankWork, beat: workA } },
      { ...localEntry(beatTool('Linear models B')), topicId: 'logistic', work: { ...blankWork, beat: workB } },
    ],
    current: 0,
  })
  return { ...changed, workspace: ensureWorkspace(changed) }
}

function room(
  data: Subject,
  revision = 0,
  extra: {
    preview?: StudioPort['preview']
    teach?: StudioPort['teach']
    otherTeacher?: string
  } = {},
) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const preview = extra.preview ?? teacher
  const teach = extra.teach ?? teacher
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision })),
    save: saved,
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview,
    teach,
    cancel: vi.fn(async () => {}),
  }
  const element = (patch: { otherTeacher?: string } = {}) => (
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      otherTeacher={'otherTeacher' in patch ? patch.otherTeacher : extra.otherTeacher}
      notify={vi.fn()}
      initial={{ data, revision }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />
  )
  const view = render(element())
  return { saved, teacher, preview, teach, port, unmount: view.unmount, rerender: (patch?: { otherTeacher?: string }) => view.rerender(element(patch)) }
}

test('an empty desk opens on Today, and Enter starts the lead without asking the teacher', async () => {
  const user = userEvent.setup()
  const data = subject({ bank: [confirmed(Date.now() - dayMs)] })
  const { teacher, saved } = room(data)
  const card = await screen.findByRole('region', { name: 'Today' })
  const lead = await screen.findByRole('button', { name: /Review 1 item/ })
  await waitFor(() => expect(lead).toHaveFocus())
  expect(card).toBeVisible()
  await user.keyboard('{Enter}')
  // Reviews lead, so the Practice card takes the desk. Both are local.
  await waitFor(() => expect(document.querySelector('.practice')).not.toBeNull())
  expect(teacher).not.toHaveBeenCalled()
  expectNoEvidenceChange(data, saved)
})

test('open cards show the slim Today bar without taking focus, and Progress keeps its one-line lead', async () => {
  const user = userEvent.setup()
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  const { teacher, saved } = room(data)
  await waitFor(() => expect(document.querySelector('.desk-stage')).not.toBeNull())
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(bar).toHaveClass('today-bar')
  expect(document.querySelector('.today-card')).toBeNull()
  expect(bar.querySelector('.today-bar-reason')!.textContent).toContain('Due today')
  const lead = within(bar).getByRole('button', { name: /Review 1 item/ })
  expect(within(bar).getByRole('button', { name: /Other options/ })).toBeVisible()
  expect(within(bar).getByRole('button', { name: 'Close Today' })).toBeVisible()
  // Opening the room with cards does not pull focus from the learner.
  expect(lead).not.toHaveFocus()

  // Progress still borrows the same one-line lead, and its button starts it locally.
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  const line = await screen.findByText(/^Today:/)
  expect(line.parentElement!.textContent).toContain('Review 1 item')
  await user.click(within(line.parentElement!).getByRole('button', { name: 'Review 1 item' }))
  await waitFor(() => expect(document.querySelector('.practice')).not.toBeNull())
  expect(teacher).not.toHaveBeenCalled()
  expectNoEvidenceChange(data, saved)
})

test('a mid-way Beat leads over a due review in the bar, and Continue reopens the Beat instead of review', async () => {
  const user = userEvent.setup()
  const base = withBeat()
  const entry = base.threads[0]!.entries[0]!
  const started = changeMain(base, {
    entries: [{ ...entry, work: { ...entry.work, beat: { stage: 0, inputs: { '0:1': '1' }, touchedAt: Date.now() } } }],
    current: 0,
  })
  const data: Subject = {
    ...started,
    workspace: ensureWorkspace(started),
    bank: [confirmed(Date.now() - dayMs)],
  }
  const { teacher, saved } = room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(bar.querySelector('.today-bar-reason')!.textContent).toContain('part-way through this Beat')
  const lead = within(bar).getByRole('button', { name: /Continue: First-order linear/ })
  expect(lead.textContent).toContain('Continue: First-order linear')
  expect(within(bar).queryByRole('button', { name: /Review 1 item/ })).toBeNull()
  await user.click(lead)
  await waitFor(() => expect(document.querySelector('.beat-view')).not.toBeNull())
  expect(document.querySelector('.practice')).toBeNull()
  expect(teacher).not.toHaveBeenCalled()
  await waitFor(() => expect(saved).toHaveBeenCalled())
  expectNoEvidenceChange(data, saved)
})

test('/today opens the card on an empty desk and Escape dismisses it for the visit', async () => {
  const user = userEvent.setup()
  const data = subject()
  const { teacher, port, saved } = room(data)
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
  expectNoEvidenceChange(data, saved)
})

test('/today with an empty composer focuses the lead, and Enter starts it', async () => {
  const user = userEvent.setup()
  const data = subject({ bank: [confirmed(Date.now() - dayMs)] })
  const { teacher, saved } = room(data)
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
  expectNoEvidenceChange(data, saved)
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

test('choosing a /f bank match opens it in the Bank module and dismisses Today on an empty desk', async () => {
  const user = userEvent.setup()
  const data = { ...subject(), bank: [confirmed(Date.now())] }
  const { teacher, saved } = room(data)
  await screen.findByRole('region', { name: 'Today' })
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('/f mse')
  expect(screen.getByRole('listbox', { name: 'Bank matches' })).toBeVisible()
  await user.keyboard('{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' })
  expect(within(article).getByText('MSE = SSE / (n - p)')).toBeVisible()
  expect(article.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(teacher).not.toHaveBeenCalled()
  expectNoEvidenceChange(data, saved)
})

test('reopening Today over a saved draft keeps the composer, and Enter sends that draft', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...subject(),
    threads: subject().threads.map((thread) => ({ ...thread, draft: 'What is a repeated root?' })),
  }
  // A subject already saved once, so sending the draft can reach the teacher.
  const { teacher, saved } = room(data, 1)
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
  expectNoEvidenceChange(data, saved)
})

test('a subject with no open card shows the full Today card on the desk', async () => {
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
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(card).toHaveClass('today-card')
  expect(card.querySelector('.today-offer')!.textContent).toContain('sign flips')
})

test('a subject whose only cards are closed shows the full Today card on open, and closing it hides it for the visit', async () => {
  const user = userEvent.setup()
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
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(card).toHaveClass('today-card')
  expect(document.querySelector('.today-bar')).toBeNull()
  const lead = card.querySelector<HTMLButtonElement>('.today-lead')!
  expect(lead).toBeVisible()
  await waitFor(() => expect(lead).toHaveFocus())
  // Closing the full card hides it for this visit.
  await user.click(within(card).getByRole('button', { name: 'Close Today' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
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
  const data = subject({ evidence: answered })
  const { teacher, saved } = room(data)
  const card = await screen.findByRole('region', { name: 'Today' })
  // Focus lands in an effect after the card appears.
  await waitFor(() => expect(within(card).getByRole('button', { name: /Ask for something new/ })).toHaveFocus())
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(teacher).not.toHaveBeenCalled()
  expect(saved).not.toHaveBeenCalled()
  expectNoEvidenceChange(data, saved)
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
  expectNoEvidenceChange(data, saved)
})

test('Continue opens the Beat the learner was just in, after another Beat was created', async () => {
  const user = userEvent.setup()
  // Relative to now: fixed dates went stale after two days and Today stopped offering Continue.
  const hour = 3_600_000
  const first = Date.now() - 26 * hour
  const second = Date.now() - 4 * hour
  const worked = Date.now() - 2 * hour
  let data = twoBeats(
    { stage: 0, inputs: { '0:1': '1' }, touchedAt: first },
    { stage: 0, inputs: { '0:1': '2' }, touchedAt: second },
  )
  const modA = data.workspace!.modules.find((mod) => mod.topicId === 'first-order')!
  const modB = data.workspace!.modules.find((mod) => mod.topicId === 'logistic')!
  // B arrives and tucks A away; then the learner reopens A and works in it.
  data = closeModule(data, modA.id)
  data = openModule(data, modB.id)
  data = openModule(data, modA.id)
  const liveA = data.workspace!.modules.find((mod) => mod.id === modA.id)!
  if (liveA.kind !== 'activity') throw new Error('expected an activity')
  data = updateModuleWork(data, modA.id, {
    ...liveA.work,
    beat: { stage: 0, inputs: { '0:1': '1' }, touchedAt: worked },
  })
  data = { ...data, bank: [confirmed(Date.now() - dayMs)] }
  const { teacher, saved } = room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(within(bar).getByRole('button', { name: /Continue: First-order linear/ })).toBeVisible()
  await user.click(within(bar).getByRole('button', { name: /Continue: First-order linear/ }))
  await waitFor(() => expect(document.querySelector('.beat-view')).not.toBeNull())
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].workspace?.focused).toBe(modA.id))
  const after = saved.mock.calls.at(-1)![0] as Subject
  expect(after.workspace?.modules.find((mod) => mod.id === modA.id)).toMatchObject({ open: true })
  expect(after.workspace?.modules.find((mod) => mod.id === modA.id)?.minimized).toBeUndefined()
  expect(teacher).not.toHaveBeenCalled()
  expectNoEvidenceChange(data, saved)
})

test('Continue reopens a minimized or closed Beat and focuses it', async () => {
  for (const collapse of ['minimize', 'close'] as const) {
    const user = userEvent.setup()
    const base = withBeat()
    const entry = base.threads[0]!.entries[0]!
    const started = changeMain(base, {
      entries: [
        {
          ...entry,
          work: { ...entry.work, beat: { stage: 0, inputs: { '0:1': '1' }, touchedAt: Date.now() } },
        },
      ],
      current: 0,
    })
    let data: Subject = {
      ...started,
      workspace: ensureWorkspace(started),
      bank: [confirmed(Date.now() - dayMs)],
    }
    const mod = data.workspace!.modules[0]!
    data = collapse === 'minimize' ? minimizeModule(data, mod.id) : closeModule(data, mod.id)
    const { teacher, saved, unmount } = room(data)
    const card = await screen.findByRole('region', { name: 'Today' })
    expect(card).toHaveClass('today-card')
    expect(document.querySelector('.beat-view')).toBeNull()

    const lead = within(card).getByRole('button', { name: /Continue: First-order linear/ })
    await user.click(lead)
    await waitFor(() => expect(document.querySelector('.beat-view')).not.toBeNull())
    await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].workspace?.focused).toBe(mod.id))
    const after = saved.mock.calls.at(-1)![0] as Subject
    expect(after.workspace?.modules.find((candidate) => candidate.id === mod.id)).toMatchObject({ open: true })
    expect(after.workspace?.modules.find((candidate) => candidate.id === mod.id)?.minimized).toBeUndefined()
    expect(teacher).not.toHaveBeenCalled()
    expectNoEvidenceChange(data, saved)
    unmount()
  }
})

test('a stale Beat does not lead over due review, returns behind Other options in the bar, and Resume opens that module focused', async () => {
  const user = userEvent.setup()
  const at = Date.now()
  // A second open card keeps the bar on the desk while the stale Beat itself is closed.
  const changed = changeMain(subject(), {
    entries: [
      { ...localEntry(beatTool('Linear models A')), topicId: 'first-order', work: { ...blankWork, beat: { stage: 0, inputs: { '0:1': '1' }, touchedAt: at - 3 * dayMs } } },
      { ...localEntry(beatTool('Linear models B')), topicId: 'logistic', work: { ...blankWork, beat: { stage: 0 } } },
    ],
    current: 0,
  })
  const withOpen: Subject = { ...changed, workspace: ensureWorkspace(changed) }
  const modA = withOpen.workspace!.modules.find((mod) => mod.topicId === 'first-order')!
  const modB = withOpen.workspace!.modules.find((mod) => mod.topicId === 'logistic')!
  const data: Subject = {
    ...openModule(closeModule(withOpen, modA.id), modB.id),
    bank: [confirmed(at - dayMs)],
  }
  const { teacher, saved, unmount } = room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(within(bar).getByRole('button', { name: /Review 1 item/ })).toBeVisible()
  expect(within(bar).queryByRole('button', { name: /Continue:/ })).toBeNull()
  await user.click(within(bar).getByRole('button', { name: /Other options/ }))
  const returns = bar.querySelector('.today-returns')!
  expect(returns.textContent).toContain('First-order linear')
  expect(returns.textContent).toMatch(/left \d{4}-\d{2}-\d{2}/)
  expect(returns.textContent).not.toMatch(/back \d{4}-\d{2}-\d{2}/)
  await user.click(within(bar).getByRole('button', { name: 'Resume' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].workspace?.focused).toBe(modA.id))
  const after = saved.mock.calls.at(-1)![0] as Subject
  expect(after.workspace?.modules.find((mod) => mod.id === modA.id)).toMatchObject({ open: true })
  expect(after.workspace?.modules.find((mod) => mod.id === modA.id)?.minimized).toBeUndefined()
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(teacher).not.toHaveBeenCalled()
  expectNoEvidenceChange(data, saved)
  unmount()
})

test('the Today card reports a failed ranking load and Retry loads it again', async () => {
  const user = userEvent.setup()
  const mocked = vi.mocked(loadToday)
  mocked.mockRejectedValueOnce(new Error('chunk failed'))
  room(subject())
  expect(await screen.findByText("Today couldn't load.")).toBeVisible()
  expect(screen.queryByText('Opening Today…')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /First-order linear/ })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  const lead = await screen.findByRole('button', { name: /Start: First-order linear/ })
  expect(lead).toBeVisible()
})

test('/today retries a failed ranking load and focuses the bar lead after Retry succeeds', async () => {
  const user = userEvent.setup()
  const mocked = vi.mocked(loadToday)
  let rejectFirst!: (reason: Error) => void
  mocked.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectFirst = reject
      }),
  )
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  const { saved } = room(data)
  await waitFor(() => expect(rejectFirst).toBeDefined())
  await act(async () => {
    rejectFirst(new Error('chunk failed'))
  })
  const draft = screen.getByLabelText('Ask the teacher')
  await user.click(draft)
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  const lead = await screen.findByRole('button', { name: /Review 1 item/ })
  await waitFor(() => expect(lead).toHaveFocus())
  expect(mocked).toHaveBeenCalledTimes(2)
  expectNoEvidenceChange(data, saved)
})


test('closing the bar hides Today for the visit, even when the last open card closes', async () => {
  const user = userEvent.setup()
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(bar).toHaveClass('today-bar')
  await user.click(within(bar).getByRole('button', { name: 'Close Today' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  await user.click(screen.getByRole('button', { name: 'Close Linear models' }))
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Close Linear models' })).not.toBeInTheDocument(),
  )
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
})

test('closing the last open card leaves the full Today card on the desk', async () => {
  const user = userEvent.setup()
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(bar).toHaveClass('today-bar')
  await user.click(screen.getByRole('button', { name: 'Close Linear models' }))
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(card).toHaveClass('today-card')
  expect(within(card).getByRole('button', { name: /Review 1 item/ })).toBeVisible()
})

test('/today focuses the bar lead and pressing it again re-focuses the lead', async () => {
  const user = userEvent.setup()
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  const lead = within(bar).getByRole('button', { name: /Review 1 item/ })
  expect(lead).not.toHaveFocus()
  await user.click(screen.getByLabelText('Ask the teacher'))
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(lead).toHaveFocus())
  expect(document.querySelector('.desk-stage')).not.toBeNull()
  expect(screen.queryByText(/^Today:/)).not.toBeInTheDocument()
  await user.click(screen.getByLabelText('Ask the teacher'))
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(lead).toHaveFocus())
})

test('/today pressed again on the full card re-focuses its lead', async () => {
  const user = userEvent.setup()
  room(subject({ bank: [confirmed(Date.now() - dayMs)] }))
  const card = await screen.findByRole('region', { name: 'Today' })
  const lead = within(card).getByRole('button', { name: /Review 1 item/ })
  await waitFor(() => expect(lead).toHaveFocus())
  const other = within(card).getByText('Other options')
  other.focus()
  expect(lead).not.toHaveFocus()
  await user.click(screen.getByLabelText('Ask the teacher'))
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(lead).toHaveFocus())
})

test('Today still leads for a learner who keeps Line focus on', async () => {
  const data = withBeat()
  const view = room({ ...data, bank: [confirmed(Date.now() - dayMs)], access: { lineFocus: true } })
  expect(await screen.findByRole('region', { name: 'Today' })).toBeVisible()
  view.unmount()
  const ws = ensureWorkspace(data)
  const closed = closeModule({ ...data, workspace: ws }, ws.modules[0]!.id)
  room({ ...closed, bank: [confirmed(Date.now() - dayMs)], access: { lineFocus: true } })
  expect(await screen.findByRole('region', { name: 'Today' })).toBeVisible()
})

test('the bar shows a failed ranking load with Retry, and a throw inside the load callback is caught too', async () => {
  const user = userEvent.setup()
  const mocked = vi.mocked(loadToday)
  mocked.mockRejectedValueOnce(new Error('chunk failed'))
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  const first = room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(within(bar).getByText("Today couldn't load.")).toBeVisible()
  await user.click(within(bar).getByRole('button', { name: 'Retry' }))
  const retried = await screen.findByRole('region', { name: 'Today' })
  expect(await within(retried).findByRole('button', { name: /Review 1 item/ })).toBeVisible()
  first.unmount()

  mocked.mockResolvedValueOnce({
    today: () => {
      throw new Error('ranking threw')
    },
    sameTodayInputs: () => true,
  } as unknown as Awaited<ReturnType<typeof loadToday>>)
  room(data)
  const failed = await screen.findByRole('region', { name: 'Today' })
  expect(await within(failed).findByText("Today couldn't load.")).toBeVisible()
  expect(within(failed).getByRole('button', { name: 'Retry' })).toBeVisible()
})

test('Progress shows a failed Today load with Retry too', async () => {
  const user = userEvent.setup()
  vi.mocked(loadToday).mockRejectedValueOnce(new Error('chunk failed'))
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  await within(bar).findByText("Today couldn't load.")
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  expect(await screen.findByText("Today couldn't load.")).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  const line = await screen.findByText(/^Today:/)
  expect(line.parentElement!.textContent).toContain('Review 1 item')
})

test('Resuming a stale Beat whose module is gone shows a plain notice without unparking a beat id or stopping', async () => {
  const user = userEvent.setup()
  vi.mocked(loadToday).mockResolvedValueOnce({
    today: () => ({
      lead: { kind: 'reviews', reason: 'Due today — review now while they’re fresh.' },
      due: { dueToday: 1, backlog: 1, estimateMinutes: 1 },
      returns: [
        {
          id: 'beat:gone-module',
          moduleId: 'gone-module',
          stepId: 'first-order',
          title: 'First-order linear',
          reason: 'You were part-way through this Beat.',
          leftDay: '2026-12-10',
        },
      ],
    }),
    sameTodayInputs: () => true,
  } as unknown as Awaited<ReturnType<typeof loadToday>>)
  const data = {
    ...withBeat(),
    bank: [confirmed(Date.now() - dayMs)],
    parked: [{ id: 'p1', thread: 'first', board: 0, step: 0, reason: 'Stuck.', returnBy: '2026-12-12' }],
  }
  const { teacher, saved, port } = room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  await user.click(within(bar).getByRole('button', { name: /Other options/ }))
  await user.click(within(bar).getByRole('button', { name: 'Resume' }))
  expect(await screen.findByText('That Beat is no longer on your desk.')).toBeVisible()
  expect(saved).not.toHaveBeenCalled()
  expect(port.cancel).not.toHaveBeenCalled()
  expect(teacher).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Close Linear models' })).toBeVisible()
})

test('opening a room on a Beat does not stamp touchedAt', async () => {
  const data = withBeat()
  const { saved } = room(data)
  await waitFor(() => expect(document.querySelector('.beat-view')).not.toBeNull())
  expect(saved).not.toHaveBeenCalled()
})

test('Escape closes the Today bar popover before the bar and focus never falls to body', async () => {
  const user = userEvent.setup()
  const data = {
    ...withBeat(),
    bank: [confirmed(Date.now() - dayMs)],
    parked: [{ id: 'p1', thread: 'first', board: 0, step: 0, reason: 'Stuck.', returnBy: '2026-12-12' }],
  }
  room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  const more = within(bar).getByRole('button', { name: /Other options/ })
  await user.click(more)
  const options = within(bar).getByRole('region', { name: 'Other options' })
  within(options).getByRole('button', { name: 'Resume' }).focus()
  await user.keyboard('{Escape}')
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Other options' })).toBeNull()
  expect(more).toHaveFocus()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(screen.getByLabelText('Ask the teacher')).toHaveFocus()
})

test('closing the Today bar moves focus to the composer instead of body', async () => {
  const user = userEvent.setup()
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  await user.click(within(bar).getByRole('button', { name: 'Close Today' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(screen.getByLabelText('Ask the teacher')).toHaveFocus()
})

test('an empty draft, unknown slash command or over-long message leaves Today standing', async () => {
  const user = userEvent.setup()
  const data = subject({ bank: [confirmed(Date.now() - dayMs)] })
  const { teacher } = room(data)
  await screen.findByRole('region', { name: 'Today' })
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('{Enter}')
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
  await user.keyboard('/zzz')
  await user.keyboard('{Enter}')
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
  expect(screen.getByText(/No command/)).toBeVisible()
  fireEvent.change(composer, { target: { value: 'x'.repeat(4001) } })
  await user.keyboard('{Enter}')
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})

test('a blocked send leaves Today undismissed so the bar returns when the other turn ends', async () => {
  const user = userEvent.setup()
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  const { rerender, teacher } = room(data, 0, { otherTeacher: 'Algebra' })
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('A blocked question{Enter}')
  expect(teacher).not.toHaveBeenCalled()
  rerender({ otherTeacher: undefined })
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(bar).toHaveClass('today-bar')
})

test('a brand-new subject in calibration keeps Today away even from /today and says to finish first', async () => {
  const user = userEvent.setup()
  const { teacher } = room(newSubject('fresh', 'Brand new subject'))
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  expect(await screen.findByText('Finish the starting question first.')).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
  expect(teacher).not.toHaveBeenCalled()
})

test('the “no longer on your desk” notice stays visible over a saved draft', async () => {
  const user = userEvent.setup()
  vi.mocked(loadToday).mockResolvedValueOnce({
    today: () => ({
      lead: { kind: 'reviews', reason: 'Due today. Review them while they’re still fresh.' },
      due: { dueToday: 1, backlog: 1, estimateMinutes: 1 },
      returns: [
        {
          id: 'beat:gone-module',
          moduleId: 'gone-module',
          stepId: 'first-order',
          title: 'First-order linear',
          reason: 'You were part-way through this Beat.',
          leftDay: '2026-12-10',
        },
      ],
    }),
    sameTodayInputs: () => true,
  } as unknown as Awaited<ReturnType<typeof loadToday>>)
  const base = withBeat()
  const data: Subject = {
    ...base,
    bank: [confirmed(Date.now() - dayMs)],
    parked: [{ id: 'p1', thread: 'first', board: 0, step: 0, reason: 'Stuck.', returnBy: '2026-12-12' }],
    threads: base.threads.map((thread) => ({ ...thread, draft: 'My unfinished question' })),
  }
  room(data)
  const composer = await screen.findByLabelText('Ask the teacher')
  expect(composer).toHaveValue('My unfinished question')
  const bar = await screen.findByRole('region', { name: 'Today' })
  await user.click(within(bar).getByRole('button', { name: /Other options/ }))
  await user.click(within(bar).getByRole('button', { name: 'Resume' }))
  expect(await screen.findByText('That Beat is no longer on your desk.')).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('My unfinished question')
})

test('a teacher turn hides the Today bar and it stays hidden after the reply within the visit', async () => {
  const user = userEvent.setup()
  let approve!: (value: string) => void
  const preview = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        approve = resolve
      }),
  )
  const teach = vi.fn(async () => JSON.stringify({ text: 'Here is your answer.' }))
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data, 1, { preview, teach })
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(bar).toHaveClass('today-bar')
  const composer = screen.getByLabelText('Ask the teacher')
  await user.type(composer, 'Why does this work?{Enter}')
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  await act(async () => approve('approved'))
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  expect(await screen.findByText('Here is your answer.')).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
})

test('typing in the composer does not re-rank Today', async () => {
  const user = userEvent.setup()
  const imported = await vi.importActual<typeof import('../app')>('../app')
  const real = await imported.loadToday()
  const today = vi.fn(real.today)
  vi.mocked(loadToday).mockResolvedValueOnce({ ...real, today })
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  await screen.findByRole('region', { name: 'Today' })
  await waitFor(() => expect(today).toHaveBeenCalledTimes(1))
  const composer = screen.getByLabelText('Ask the teacher')
  await user.type(composer, 'a question still being typed')
  expect(today).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
})

test('a late Today bar reserves its slot and leaves focus in the composer when the plan arrives', async () => {
  const user = userEvent.setup()
  const imported = await vi.importActual<typeof import('../app')>('../app')
  const real = await imported.loadToday()
  let resolveLoad!: (value: Awaited<ReturnType<typeof imported.loadToday>>) => void
  vi.mocked(loadToday).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveLoad = resolve
      }),
  )
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  await waitFor(() => expect(document.querySelector('.today-bar-slot')).not.toBeNull())
  const slot = document.querySelector<HTMLElement>('.today-bar-slot')!
  expect(slot).toHaveAttribute('aria-hidden', 'true')
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('Half-written')
  expect(composer).toHaveFocus()
  await act(async () => resolveLoad(real))
  const bar = await screen.findByRole('region', { name: 'Today' })
  expect(bar).toHaveClass('today-bar')
  expect(document.querySelector('.today-bar-slot')).toBeNull()
  expect(composer).toHaveFocus()
  expect(composer).toHaveValue('Half-written')
})


test('typing and erasing back to empty after /today leaves focus in the composer instead of stealing it back to Today', async () => {
  const user = userEvent.setup()
  room(subject())
  await screen.findByRole('region', { name: 'Today' })
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.keyboard('/today{Enter}')
  const card = await screen.findByRole('region', { name: 'Today' })
  await waitFor(() => expect(within(card).getByRole('button', { name: /Start: First-order linear/ })).toHaveFocus())
  await user.click(composer)
  await user.type(composer, 'a')
  expect(composer).toHaveFocus()
  await user.keyboard('{Backspace}')
  expect(composer).toHaveValue('')
  expect(composer).toHaveFocus()
})

test('clicking Close while focus rests on body returns focus to the composer', async () => {
  const data = { ...withBeat(), bank: [confirmed(Date.now() - dayMs)] }
  room(data)
  const bar = await screen.findByRole('region', { name: 'Today' })
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  expect(document.activeElement).toBe(document.body)
  fireEvent.click(within(bar).getByRole('button', { name: 'Close Today' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  expect(screen.getByLabelText('Ask the teacher')).toHaveFocus()
})
