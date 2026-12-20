import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import {
  addModule,
  createActivityModule,
  createReferenceModule,
  createWalkthroughModule,
  ensureWorkspace,
  localEntry,
  newSubject,
  startSitting,
  subjectItems,
} from '../src/app'
import { bankEntry, beat, type StudioPort, type Subject } from '../src/contracts'
import { SittingSurface } from '../src/ui/SittingSurface'
import { StudyRoom } from '../src/ui/StudyRoom'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const tool = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'BEAT-TITLE-9137',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'BEAT-QUESTION-9137',
          answerExpr: '1',
          why: 'BEAT-WHY-9137',
          hints: ['BEAT-HINT-9137'],
          walkthrough: { title: 'BEAT-WALK-9137', steps: [{ how: 'BEAT-STEP-9137', why: 'Why.' }] },
        },
      ],
    },
  ],
})

const draft = 'My unsent draft survives the sitting.'

function sittingSubject(): Subject {
  const entry = bankEntry.parse({
    id: 'b-sheet',
    kind: 'formula',
    title: 'MSE',
    body: 'BANK-BODY-9137',
    topic: 'algebra',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
  })
  let data = newSubject('calc', 'Calculus')
  data = addModule(
    data,
    createReferenceModule('sheet', { title: 'REFERENCE-TITLE-9137', sections: [{ body: 'REFERENCE-BODY-9137' }] }, 1),
  )
  data = addModule(
    data,
    createWalkthroughModule(
      'walk',
      { title: 'WALK-TITLE-9137', steps: [{ how: 'WALK-STEP-9137', why: 'Walk why.' }] },
      2,
    ),
  )
  data = addModule(
    data,
    createActivityModule('beat-mod', tool, 3, [], 'agent', 'algebra', 0, { role: 'primary' }),
  )
  data = {
    ...data,
    topics: ['algebra'],
    journey: {
      steps: [{ id: 'algebra', topic: 'algebra', task: 'Practice', minutes: 5 }],
      next: 'algebra',
      reason: 'Start here.',
      accepted: 1,
      archived: [],
    },
    contract: { exam: { date: '2026-12-20' } },
    bank: [entry],
    sheet: { entryIds: ['b-sheet'], updatedAt: 1 },
    threads: [
      {
        ...data.threads[0]!,
        entries: [{ ...localEntry(tool), topicId: 'algebra' }],
        draft,
        current: 0,
      },
    ],
  }
  const items = subjectItems(data)
  const bankItem = items.find((item) => item.ref.kind === 'bank')!
  const checkpointItem = items.find((item) => item.ref.kind === 'checkpoint' && item.ref.variant === 0)!
  const started = startSitting(
    data,
    { now: 10, day: '2026-12-14', id: () => 'sit-1' },
    { itemIds: [bankItem.id, checkpointItem.id] },
  )
  expect(started.reason).toBeUndefined()
  return started.data
}

function portFor(initial: Subject) {
  let saved = initial
  const save = vi.fn<StudioPort['save']>(async (next, revision) => {
    saved = next
    return revision + 1
  })
  const port: StudioPort = {
    findMaterials: async () => [],
    readMaterial: async () => [],
    list: async () => [saved],
    load: async () => ({ data: saved, revision: 1 }),
    save,
    setup: async () => 'ready',
    preview: vi.fn<StudioPort['preview']>(async (share) => share.focus),
    teach: vi.fn<StudioPort['teach']>(async () => JSON.stringify({ text: 'Here.' })),
    cancel: async () => {},
    previewChat: vi.fn<NonNullable<StudioPort['previewChat']>>(async (share) => share.focus),
    chat: vi.fn<NonNullable<StudioPort['chat']>>(async () => 'Answer'),
  }
  return { port, saved: () => saved, save }
}

function openRoom(initial: Subject) {
  const { port, saved, save } = portFor(initial)
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data: initial, revision: 1 }}
      model="gemini-4-neon-medium"
      install="local"
      setup={() => {}}
      home={() => {}}
    />,
  )
  return { saved, save, port }
}

const wall = ['.whiteboard', '.study-log', '.study-compose', '.practice', '.bank-module', '.today-shell']

test('an active sitting mounts only the sitting surface and refuses desk shortcuts', async () => {
  const user = userEvent.setup()
  openRoom(sittingSubject())

  expect(await screen.findByRole('heading', { name: 'Exam sitting' })).toBeVisible()
  expect(screen.getByText('2 questions')).toBeVisible()
  expect(screen.getByRole('region', { name: 'Questions' })).toHaveAttribute('data-sitting-questions')
  expect(screen.getByRole('button', { name: 'Submit' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Abandon' })).toBeVisible()

  // No desk, composer, chat log, module chat, navigation, bank text, walkthrough steps or Beat answers.
  expect(screen.queryByLabelText('Ask the teacher')).not.toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Subject' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Notebook' })).not.toBeInTheDocument()
  for (const selector of wall) expect(document.querySelector(selector), selector).toBeNull()
  for (const hidden of [
    'BANK-BODY-9137',
    'BEAT-QUESTION-9137',
    'BEAT-WHY-9137',
    'BEAT-HINT-9137',
    'BEAT-STEP-9137',
    'REFERENCE-BODY-9137',
    'WALK-TITLE-9137',
    'WALK-STEP-9137',
  ]) {
    expect(document.body.textContent, hidden).not.toContain(hidden)
  }

  // Desk shortcuts do nothing but say help is off; they open no palette, sheet or review.
  for (const keys of ['{Meta>}k{/Meta}', '{Meta>}o{/Meta}', '{Meta>}s{/Meta}', '/sheet', '/review', '/f']) {
    await user.keyboard(keys)
    expect(await screen.findByText('Help is off during the sitting.')).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Review' })).not.toBeInTheDocument()
  }

  // Settings still opens during a sitting.
  await user.keyboard('{Meta>},{/Meta}')
  const settings = await screen.findByRole('dialog', { name: 'Subject settings' })
  expect(settings).toBeVisible()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Subject settings' })).not.toBeInTheDocument())
})

test('Abandon asks to confirm, then returns the room with the draft intact and cards still shelved', async () => {
  const user = userEvent.setup()
  const { saved } = openRoom(sittingSubject())
  await screen.findByRole('heading', { name: 'Exam sitting' })

  await user.click(screen.getByRole('button', { name: 'Abandon' }))
  const confirm = await screen.findByRole('dialog', { name: 'Abandon the sitting?' })
  await user.click(within(confirm).getByRole('button', { name: 'Abandon sitting' }))

  const composer = await screen.findByLabelText('Ask the teacher')
  expect(composer).toHaveValue(draft)
  expect(screen.queryByRole('heading', { name: 'Exam sitting' })).not.toBeInTheDocument()
  await waitFor(() => expect(saved().sitting?.status).toBe('incomplete'))
  expect(saved().threads[0]!.draft).toBe(draft)
  const modules = ensureWorkspace(saved()).modules
  expect(modules.filter((m) => m.open).every((m) => m.minimized === true)).toBe(true)
})

test('Submit asks to confirm, then returns the room with the draft intact', async () => {
  const user = userEvent.setup()
  const { saved } = openRoom(sittingSubject())
  await screen.findByRole('heading', { name: 'Exam sitting' })

  await user.click(screen.getByRole('button', { name: 'Submit' }))
  const confirm = await screen.findByRole('dialog', { name: 'Submit the sitting?' })
  await user.click(within(confirm).getByRole('button', { name: 'Keep working' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Exam sitting' })).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Submit' }))
  const again = await screen.findByRole('dialog', { name: 'Submit the sitting?' })
  await user.click(within(again).getByRole('button', { name: 'Submit sitting' }))

  const composer = await screen.findByLabelText('Ask the teacher')
  expect(composer).toHaveValue(draft)
  expect(screen.queryByRole('heading', { name: 'Exam sitting' })).not.toBeInTheDocument()
  await waitFor(() => expect(saved().sitting?.status).toBe('submitted'))
  expect(await screen.findByRole('dialog', { name: 'Blind review' })).toBeVisible()
  expect(saved().threads[0]!.draft).toBe(draft)
  const modules = ensureWorkspace(saved()).modules
  expect(modules.filter((m) => m.open).every((m) => m.minimized === true)).toBe(true)
})

test('the sitting surface exposes a marked question slot to a later UI lane', async () => {
  const data = sittingSubject()
  const sitting = data.sitting!
  const answer = vi.fn()
  const flag = vi.fn()
  const toggleClock = vi.fn()
  render(
    <SittingSurface
      data={data}
      sitting={sitting}
      answer={answer}
      flag={flag}
      toggleClock={toggleClock}
      onSubmit={() => {}}
      onAbandon={() => {}}
      renderQuestions={({ items }) => (
        <ul aria-label="Served items">
          {items.map((item) => (
            <li key={item.id}>{item.stem}</li>
          ))}
        </ul>
      )}
    />,
  )
  const slot = screen.getByRole('region', { name: 'Questions' })
  expect(within(slot).getByRole('list', { name: 'Served items' })).toBeVisible()
  expect(within(slot).getByText('MSE')).toBeVisible()
  expect(within(slot).getByText('BEAT-QUESTION-9137')).toBeVisible()
})

test('Progress opens local exam practice without touching the draft', async () => {
  const user = userEvent.setup()
  const initial = sittingSubject()
  delete initial.sitting
  openRoom(initial)
  await user.click(await screen.findByRole('button', { name: 'Progress' }))
  await user.click(await screen.findByRole('button', { name: 'Exam sitting' }))
  const setup = await screen.findByRole('dialog', { name: 'Set up a sitting' })
  await user.click(within(setup).getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: 'Mixed practice' }))
  expect(await screen.findByRole('dialog', { name: 'Mixed practice' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Blind review' })).not.toBeInTheDocument()
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  expect(await screen.findByLabelText('Ask the teacher')).toHaveValue(draft)
})

test.each([
  ['/sit Midterm', 'Set up a sitting · Midterm'],
  ['/mix 8', 'Mixed practice'],
  ['/blind', 'Blind review'],
])('%s opens inside the room without contacting a teacher', async (command, title) => {
  const user = userEvent.setup()
  const initial = sittingSubject()
  delete initial.sitting
  const { port } = openRoom(initial)
  const box = await screen.findByLabelText('Ask the teacher')
  await user.clear(box)
  await user.type(box, command + '{Enter}')
  expect(await screen.findByRole('dialog', { name: title })).toBeVisible()
  expect(port.teach).not.toHaveBeenCalled()
  expect(port.preview).not.toHaveBeenCalled()
})

test('a learner can launch from Progress, answer, flag, submit and retry inside the room', async () => {
  const user = userEvent.setup()
  const initial = sittingSubject()
  delete initial.sitting
  const { port, saved } = openRoom(initial)
  await user.click(await screen.findByRole('button', { name: 'Progress' }))
  await user.click(await screen.findByRole('button', { name: 'Exam sitting' }))
  await user.click(await screen.findByRole('button', { name: 'Start sitting' }))
  await user.type(await screen.findByLabelText('Answer question 1'), '13')
  await user.click(screen.getByLabelText('Flag question 1'))
  await user.click(screen.getByRole('button', { name: 'Submit' }))
  await user.click(screen.getByRole('button', { name: 'Submit sitting' }))
  const review = await screen.findByRole('dialog', { name: 'Blind review' })
  await user.type(await within(review).findByLabelText('Blind answer for question 1'), '1')
  await user.click(within(review).getByRole('button', { name: 'Save blind answer' }))
  expect(await within(review).findByRole('button', { name: 'Compare with the key' })).toBeVisible()
  await waitFor(() => expect(saved().sitting?.status).toBe('submitted'))
  expect(saved().threads[0]!.draft).toBe(draft)
  expect(port.teach).not.toHaveBeenCalled()
})

test('/open reaches a Bank entry by title without sending the draft', async () => {
  const user = userEvent.setup()
  const initial = sittingSubject()
  delete initial.sitting
  const { port } = openRoom(initial)
  const box = await screen.findByLabelText('Ask the teacher')
  await user.clear(box)
  await user.type(box, '/open MSE{Enter}')
  await waitFor(() => expect(document.querySelector('[data-bank-entry-id="b-sheet"] .bank-module-toggle')).toHaveAttribute('aria-expanded', 'true'))
  expect(port.teach).not.toHaveBeenCalled()
})

test('a permitted exam sheet typesets formulas without opening the Bank', async () => {
  const user = userEvent.setup()
  const data = sittingSubject()
  data.contract = { exam: { date: '2026-12-20', sheet: 'One A4 page' } }
  data.bank = [{ ...data.bank![0]!, body: String.raw`$$\frac{1}{n}$$` }]
  openRoom(data)
  await user.click(await screen.findByRole('button', { name: 'Show exam sheet' }))
  expect(screen.getByRole('region', { name: 'Exam sheet' }).querySelector('.katex .mfrac')).not.toBeNull()
  expect(document.querySelector('.bank-module')).toBeNull()
})
