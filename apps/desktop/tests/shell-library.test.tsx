import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import {
  addModule,
  changeMain,
  closeModule,
  createReferenceModule,
  localEntry,
  newSubject,
  saveModule,
  starter,
} from '../src/app'
import { subject, teacherModels, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import { Shell } from '../src/ui/Shell'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function librarySubject(): Subject {
  let data = newSubject('s1', 'Differential equations')
  data = addModule(
    data,
    createReferenceModule('saved-ref', { title: 'Trig identities', sections: [{ body: 'sin^2 x + cos^2 x = 1' }] }, 1),
  )
  data = saveModule(data, 'saved-ref', 2).data
  data = closeModule(data, 'saved-ref')
  data = addModule(
    data,
    createReferenceModule('closed-card', { title: 'Laplace pairs', sections: [{ body: 'L{1} = 1/s' }] }, 3),
  )
  data = closeModule(data, 'closed-card')
  return {
    ...data,
    sources: [
      { id: 'u1', name: 'Lecture 6.pdf', disk: { path: 'Prentis/Uploads/Lecture 6.pdf', size: 1200, stamp: '1' } },
    ],
    bank: [entry()],
  }
}

function room(data: Subject, over: Partial<StudioPort> = {}) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
    save: saved,
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: teacher,
    teach: teacher,
    cancel: vi.fn(async () => {}),
    ...over,
  }
  const view = render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data, revision: 0 }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
  return { saved, teacher, port, ...view }
}

function deskSubject(): Subject {
  const data = newSubject('s1', 'Calculus')
  return addModule(
    data,
    createReferenceModule('sheet', { title: 'Trig identities', sections: [{ body: 'sin^2 x + cos^2 x = 1' }] }, 1),
  )
}

test('one top bar names the subject destinations and keeps the legacy chrome out', async () => {
  const user = userEvent.setup()
  const data = newSubject('s1', 'Calculus')
  mainThreadEntries(data)
  room(data)
  const top = screen.getByRole('region', { name: 'Subject top bar' })
  const nav = within(top).getByRole('navigation', { name: 'Subject' })
  expect(within(nav).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
    'Learn',
    'Progress',
    'Library',
  ])
  expect(screen.queryByRole('button', { name: 'Topics' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Artifacts' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Notebook' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Subject folder' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Appearance' })).toBeNull()
  expect(screen.queryByText('Paper')).toBeNull()
  expect(screen.queryByText('Blueprint')).toBeNull()
  expect(screen.queryByText('Saved to folder')).toBeNull()
  // Every destination is a keyboard button in the one bar.
  const progress = within(nav).getByRole('button', { name: 'Progress' })
  progress.focus()
  await user.keyboard('{Enter}')
  expect(progress).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('heading', { name: 'Calculus' })).toBeVisible()
  const library = within(nav).getByRole('button', { name: 'Library' })
  library.focus()
  await user.keyboard('{Enter}')
  expect(library).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible()
})

function mainThreadEntries(data: Subject) {
  const thread = data.threads[0]!
  thread.entries = [localEntry(starter(true)[0])]
  return data
}

test('a failed save is prominent and actionable while a healthy save shows no status chrome', async () => {
  const data = newSubject('s1', 'Calculus')
  const portBase: Partial<StudioPort> = {
    save: vi.fn(async (_data: Subject, _revision: number) => {
      throw Error('The disk is busy.')
    }),
  }
  const user = userEvent.setup()
  room(data, portBase)
  expect(screen.queryByText('Saved to folder')).toBeNull()
  expect(screen.queryByText(/Not saved/)).toBeNull()
  const input = screen.getByLabelText('Ask the teacher')
  await user.type(input, 'unsaved draft')
  await waitFor(
    () => {
      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent(/Not saved/)
      expect(within(alert).getByRole('button', { name: 'Retry save' })).toBeVisible()
    },
    { timeout: 3000 },
  )
})

test('Settings (⌘,) holds paper stock and key height, not the screen chrome', async () => {
  const user = userEvent.setup()
  room(newSubject('s1', 'Calculus'))
  expect(screen.queryByRole('button', { name: 'Appearance' })).toBeNull()
  await user.keyboard('{Meta>},{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Subject settings' })
  expect(within(dialog).getByRole('button', { name: 'Blueprint' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(dialog).getByRole('button', { name: 'Paper' }))
  await user.click(within(dialog).getByRole('button', { name: 'Low' }))
  await user.keyboard('{Escape}')
  expect(document.documentElement.dataset).toMatchObject({ theme: 'light', keys: 'low' })
  // Put the shared document root back for the rest of this file.
  await user.keyboard('{Meta>},{/Meta}')
  const restore = await screen.findByRole('dialog', { name: 'Subject settings' })
  await user.click(within(restore).getByRole('button', { name: 'Blueprint' }))
  await user.click(within(restore).getByRole('button', { name: 'Raised' }))
  await user.keyboard('{Escape}')
})

test('chat log and workbench share one named panel toggle with pressed state', async () => {
  const user = userEvent.setup()
  const data = newSubject('s1', 'Calculus')
  mainThreadEntries(data)
  room(data)
  const toggle = await screen.findByRole('button', { name: 'Chat log' })
  expect(toggle).toHaveAttribute('aria-pressed', 'false')
  expect(screen.queryByRole('button', { name: 'Hide workbench' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Show workbench' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Back to chat' })).toBeNull()
  toggle.focus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('button', { name: 'Chat log' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Chat log' })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('button', { name: 'Chat log' })).toHaveAttribute('aria-pressed', 'false')
})

test('every saveable desk card has a Save this card action running the ⌘S path', async () => {
  const user = userEvent.setup()
  const data = deskSubject()
  const { saved } = room(data)
  const save = await screen.findByRole('button', { name: 'Save this card' })
  expect(save).toHaveTextContent('Save')
  expect(save.querySelector('svg')).not.toBeNull()
  save.focus()
  await user.keyboard('{Enter}')
  const dialog = await screen.findByRole('dialog', { name: 'Save to Notebook' })
  const name = within(dialog).getByLabelText('Name')
  expect(name).toHaveValue('Trig identities · reference sheet')
  await user.clear(name)
  await user.type(name, 'My trig sheet{Enter}')
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].saved?.map((i) => i.name)).toEqual(['My trig sheet']))
  expect(await screen.findByText('Saved “My trig sheet”. Find it with ⌘O.')).toBeVisible()
})

test('a document card is not offered a Save action because ⌘S cannot save uploads', async () => {
  let data = newSubject('s1', 'Calculus')
  data = {
    ...data,
    sources: [{ id: 'u1', name: 'Notes.pdf', disk: { path: 'Prentis/Uploads/Notes.pdf', size: 10, stamp: '1' } }],
  }
  const module = {
    id: 'doc1',
    kind: 'document' as const,
    open: true,
    title: 'Notes.pdf',
    sourceId: 'u1',
    page: 1,
    zoom: 1,
    notes: [],
    createdAt: 1,
    origin: 'local' as const,
    refs: [],
    library: true,
    frame: { x: 0, y: 0, w: 1, h: 1 },
  }
  data = addModule(data, module)
  room(data)
  expect(await screen.findByRole('article', { name: 'Notes.pdf' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Save this card' })).toBeNull()
})

test('each saveable card has its own Save this card action and saves that card', async () => {
  const user = userEvent.setup()
  let data = deskSubject()
  data = addModule(
    data,
    createReferenceModule('second', { title: 'Half-angle formulas', sections: [{ body: 'sin^2 x = (1 - cos 2x)/2' }] }, 2),
  )
  const { saved } = room(data)
  const buttons = await screen.findAllByRole('button', { name: 'Save this card' })
  expect(buttons).toHaveLength(2)
  await user.click(buttons[1]!)
  const dialog = await screen.findByRole('dialog', { name: 'Save to Notebook' })
  expect(within(dialog).getByLabelText('Name')).toHaveValue('Half-angle formulas · reference sheet')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].saved?.map((i) => i.name)).toEqual(['Half-angle formulas · reference sheet']))
})

test('file badge opens the subject folder and the top bar has no Subject folder button', async () => {
  const user = userEvent.setup()
  const data = newSubject('s1', 'Calculus')
  const folder = {
    status: async () => null,
    manage: vi.fn(async () => null),
    stage: vi.fn(),
    copy: vi.fn(),
    warning: () => undefined,
  }
  room(data, { folder })
  expect(screen.queryByRole('button', { name: 'Subject folder' })).toBeNull()
  await user.click(screen.getByRole('button', { name: /Add materials/ }))
  expect(await screen.findByRole('dialog', { name: 'Subject folder' })).toBeVisible()
})

test('Library has one search over files, saved items, History and Bank, with filters and a labelled History', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible()
  const search = screen.getByRole('searchbox', { name: 'Search library' })
  const filters = within(screen.getByRole('group', { name: 'Library sections' })).getAllByRole('button')
  expect(filters.map((b) => b.textContent)).toEqual(['All', 'Files', 'Saved', 'History', 'Bank'])
  expect(screen.getAllByRole('searchbox')).toHaveLength(1)
  expect(screen.getByRole('heading', { name: 'History' })).toBeVisible()
  expect(screen.getByText('Everything you closed, removed or changed, with Undo')).toBeVisible()
  expect(screen.getByText('Lecture 6.pdf')).toBeVisible()
  expect(screen.getByText('Trig identities · reference sheet')).toBeVisible()
  expect(screen.getByText('Laplace pairs')).toBeVisible()
  expect(screen.getByText('MSE', { selector: '.math-copy' })).toBeVisible()

  // One search narrows all four kinds together.
  await user.type(search, 'laplace')
  expect(screen.queryByText('Lecture 6.pdf')).toBeNull()
  expect(screen.queryByText('Trig identities · reference sheet')).toBeNull()
  expect(screen.queryByText('MSE', { selector: '.math-copy' })).toBeNull()
  expect(screen.getByText('Laplace pairs')).toBeVisible()
  await user.clear(search)
  await user.type(search, 'lecture')
  expect(screen.getByText('Lecture 6.pdf')).toBeVisible()
  await user.clear(search)
  await user.type(search, 'trig')
  expect(screen.getByText('Trig identities · reference sheet')).toBeVisible()
  await user.clear(search)
  await user.type(search, 'mse')
  expect(screen.getByRole('button', { name: 'Open MSE in Bank' })).toBeVisible()
  // Switching section keeps what the learner typed. A bank entry is found through the
  // Library search, not duplicated into Saved.
  await user.click(screen.getByRole('button', { name: 'Saved' }))
  expect(screen.getByRole('searchbox', { name: 'Search library' })).toHaveValue('mse')
  expect(screen.queryByRole('heading', { name: 'History' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Open MSE in Bank' })).toBeNull()
  expect(screen.queryByText('MSE', { selector: '.math-copy' })).toBeNull()
})

test('selecting a Bank result reveals it in the Bank through the find path', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }))
  const search = await screen.findByRole('searchbox', { name: 'Search library' })
  await user.type(search, 'mse')
  await user.click(screen.getByRole('button', { name: 'Open MSE in Bank' }))
  const bankSearch = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(bankSearch).toHaveValue('MSE')
  const module = bankSearch.closest('[data-tile-id]') as HTMLElement
  expect(await within(module).findByRole('article', { name: 'MSE' })).toBeVisible()
})

test('/notebook still works and opens Library → Saved', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/notebook{Enter}')
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
})

test('Topics is a section of Progress and opens a topic history with exercises and artifacts', async () => {
  const user = userEvent.setup()
  const base = newSubject('s1', 'Statistics')
  const data: Subject = {
    ...changeMain(base, { entries: [{ ...localEntry(starter(true)[0]), topicId: 'sampling' }], current: 0 }),
    journey: {
      steps: [
        { id: 'sampling', topic: 'Sampling', task: 'Means', minutes: 20 },
        { id: 'intervals', topic: 'Intervals', task: 'CIs', minutes: 20 },
      ],
      next: 'sampling',
      reason: 'Start with sampling.',
      accepted: 0,
      archived: [],
    },
  }
  room(data)
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  expect(await screen.findByRole('heading', { name: 'Topics' })).toBeVisible()
  await user.click(screen.getAllByRole('button', { name: /Sampling/ }).find((b) => b.classList.contains('topic-link'))!)
  expect(await screen.findByRole('heading', { name: 'Sampling' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Created in Prentis' })).toBeVisible()
  expect(screen.getByRole('button', { name: /Uploads/ })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'History' })).toBeVisible()
  await user.click(
    within(screen.getByRole('region', { name: 'Subject top bar' })).getByRole('button', { name: 'Progress' }),
  )
  expect(await screen.findByRole('heading', { name: 'Learning path' })).toBeVisible()
})

test('removing a saved item can be undone from Library History', async () => {
  const user = userEvent.setup()
  const { saved } = room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Saved' }))
  await user.click(screen.getByRole('button', { name: 'Remove Trig identities · reference sheet from saved' }))
  await user.click(screen.getByRole('button', { name: /Confirm remove/ }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].saved).toBeUndefined())
  await user.click(screen.getByRole('button', { name: 'History' }))
  expect(await screen.findByText('Removed from saved: Trig identities · reference sheet')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].saved?.map((i) => i.name)).toEqual(['Trig identities · reference sheet']))
})

test('leaving a subject shows no last-session summary line', async () => {
  const data = deskSubject()
  const port: StudioPort = {
    list: vi.fn(async () => [{ id: data.id, name: data.name }]),
    load: vi.fn(async () => ({ data, revision: 1 })),
    save: vi.fn(async (_data: Subject, revision: number) => revision + 1),
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: vi.fn(async (share) => share.focus),
    teach: vi.fn(async () => '{}'),
    cancel: vi.fn(async () => {}),
  }
  render(<Shell mode="local" studio={port} />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Calculus' }))
  await screen.findByRole('button', { name: 'Subjects' })
  await user.click(screen.getByRole('button', { name: 'Subjects' }))
  expect(await screen.findByRole('heading', { name: 'Your subjects' })).toBeVisible()
  expect(screen.queryByText(/Last session/)).toBeNull()
  expect(screen.queryByText(/entry kept/)).toBeNull()
})

test('the same subject shell renders inside the app Shell without a second top bar', async () => {
  const data = subject.parse(deskSubject())
  const port: StudioPort = {
    list: vi.fn(async () => [{ id: data.id, name: data.name }]),
    load: vi.fn(async () => ({ data, revision: 1 })),
    save: vi.fn(async (_data: Subject, revision: number) => revision + 1),
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: vi.fn(async (share) => share.focus),
    teach: vi.fn(async () => '{}'),
    cancel: vi.fn(async () => {}),
  }
  render(<Shell mode="local" studio={port} />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Calculus' }))
  expect(await screen.findByRole('region', { name: 'Subject top bar' })).toBeVisible()
  expect(screen.getByRole('navigation', { name: 'Subject' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Appearance' })).toBeNull()
})
