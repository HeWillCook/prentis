import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import {
  addModule,
  changeMain,
  closeModule,
  createActivityModule,
  createReferenceModule,
  localEntry,
  newSubject,
  saveModule,
  starter,
} from '../src/app'
import { activity, bankEntry, blankWork, subject, teacherModels, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import { Shell } from '../src/ui/Shell'
import { useSubject } from '../src/ui/useSubject'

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
    load: vi.fn(async () => ({ data, revision: 1 })),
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
      initial={{ data, revision: 1 }}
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
  expect(await screen.findByRole('heading', { name: 'Calculus' }, { timeout: 3000 })).toBeVisible()
  const library = within(nav).getByRole('button', { name: 'Library' })
  library.focus()
  await user.keyboard('{Enter}')
  expect(library).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('heading', { name: 'Library' }, { timeout: 3000 })).toBeVisible()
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
  const dialog = await screen.findByRole('dialog', { name: 'Subject settings' }, { timeout: 3000 })
  expect(within(dialog).getByRole('button', { name: 'Blueprint' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(within(dialog).getByRole('button', { name: 'Paper' }))
  await user.click(within(dialog).getByRole('button', { name: 'Low' }))
  await user.keyboard('{Escape}')
  expect(document.documentElement.dataset).toMatchObject({ theme: 'light', keys: 'low' })
  // Put the shared document root back for the rest of this file.
  await user.keyboard('{Meta>},{/Meta}')
  const restore = await screen.findByRole('dialog', { name: 'Subject settings' }, { timeout: 3000 })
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

test('every saveable desk card has a named Save action running the ⌘S path', async () => {
  const user = userEvent.setup()
  const data = deskSubject()
  const { saved } = room(data)
  const save = await screen.findByRole('button', { name: 'Save Trig identities' })
  expect(save).toHaveTextContent('Save')
  expect(save.querySelector('svg')).not.toBeNull()
  save.focus()
  await user.keyboard('{Enter}')
  const dialog = await screen.findByRole('dialog', { name: 'Save to Library' }, { timeout: 3000 })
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
  expect(screen.queryByRole('button', { name: 'Save Notes.pdf' })).toBeNull()
})

test('each saveable card has its own Save action and saves that card', async () => {
  const user = userEvent.setup()
  let data = deskSubject()
  data = addModule(
    data,
    createReferenceModule('second', { title: 'Half-angle formulas', sections: [{ body: 'sin^2 x = (1 - cos 2x)/2' }] }, 2),
  )
  const { saved } = room(data)
  const first = await screen.findByRole('button', { name: 'Save Trig identities' })
  const second = await screen.findByRole('button', { name: 'Save Half-angle formulas' })
  expect(first).toBeVisible()
  await user.click(second)
  const dialog = await screen.findByRole('dialog', { name: 'Save to Library' }, { timeout: 3000 })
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
  expect(await screen.findByRole('dialog', { name: 'Subject folder' }, { timeout: 3000 })).toBeVisible()
})

test('Library has one search over files, saved items, History and Bank, with filters and a labelled History', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  expect(await screen.findByRole('heading', { name: 'Library' }, { timeout: 3000 })).toBeVisible()
  const search = screen.getByRole('searchbox', { name: 'Search library' })
  const filters = within(screen.getByRole('group', { name: 'Library sections' })).getAllByRole('button')
  expect(filters.map((b) => b.textContent)).toEqual(['All', 'Files', 'Saved', 'History', 'Bank'])
  expect(screen.getAllByRole('searchbox')).toHaveLength(1)
  expect(screen.getByRole('heading', { name: 'History' })).toBeVisible()
  expect(screen.getByText('Everything you closed, removed or changed. Undo works until you close this subject.')).toBeVisible()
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

test('selecting a Bank result reveals it in the Bank by entry id', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }, { timeout: 3000 }))
  const search = await screen.findByRole('searchbox', { name: 'Search library' }, { timeout: 3000 })
  await user.type(search, 'mse')
  await user.click(screen.getByRole('button', { name: 'Open MSE in Bank' }))
  const bankSearch = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  expect(bankSearch).toHaveValue('')
  const module = bankSearch.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' }, { timeout: 3000 })
  expect(article).toBeVisible()
  expect(within(article).getByRole('button', { name: 'MSE' })).toHaveAttribute('aria-expanded', 'true')
  expect(article).toHaveAttribute('data-bank-entry-id', 'b1')
})

test('/notebook still works and opens Library → Saved', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/notebook{Enter}')
  expect(await screen.findByRole('heading', { name: 'Library' }, { timeout: 3000 })).toBeVisible()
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
  expect(await screen.findByRole('heading', { name: 'Topics' }, { timeout: 3000 })).toBeVisible()
  await user.click(screen.getAllByRole('button', { name: /Sampling/ }).find((b) => b.classList.contains('topic-link'))!)
  expect(await screen.findByRole('heading', { name: 'Sampling' }, { timeout: 3000 })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Created in Prentis' })).toBeVisible()
  expect(screen.getByRole('button', { name: /Uploads/ })).toBeVisible()
  expect(screen.getByRole('searchbox', { name: 'Search materials' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'History' })).toBeVisible()
  await user.click(
    within(screen.getByRole('region', { name: 'Subject top bar' })).getByRole('button', { name: 'Progress' }),
  )
  expect(await screen.findByRole('heading', { name: 'Learning path' }, { timeout: 3000 })).toBeVisible()
})

test('removing a saved item can be undone from Library History', async () => {
  const user = userEvent.setup()
  const { saved } = room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Saved' }, { timeout: 3000 }))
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


test('a failed save stays visible while the learner types and clears only after a save succeeds', async () => {
  const user = userEvent.setup()
  let fail = true
  const data = newSubject('s1', 'Calculus')
  const save = vi.fn(async (_data: Subject, revision: number) => {
    if (fail) throw Error('The disk is busy.')
    return revision + 1
  })
  room(data, { save })
  const input = screen.getByLabelText('Ask the teacher')
  await user.type(input, 'first')
  const alert = await screen.findByText(/Not saved · The disk is busy/)
  expect(alert).toBeVisible()
  await user.type(input, ' more')
  expect(screen.getByText(/Not saved · The disk is busy/)).toBeVisible()
  fail = false
  await waitFor(() => expect(screen.queryByText(/Not saved/)).toBeNull(), { timeout: 3000 })
})

test('a failed save while adding files raises the save alert and Retry save clears it after a later save', async () => {
  const user = userEvent.setup()
  const data = newSubject('uploads', 'Uploads')
  let fail = true
  const save = vi.fn(async (_data: Subject, revision: number) => {
    if (fail) throw Error('The disk is busy.')
    return revision + 1
  })
  const folder: NonNullable<StudioPort['folder']> = {
    status: async () => '/course',
    manage: vi.fn(async () => ({ root: '/course', revision: 1, files: [], edits: [], warnings: [] })),
    stage: vi.fn(async () => {}),
    copy: vi.fn(async () => ({ path: 'Prentis/Uploads/Notes.md', size: 5, stamp: 'x' })),
    warning: () => undefined,
  }
  room(data, { save, folder })
  await user.click(await screen.findByRole('button', { name: 'Add materials' }))
  const dialog = await screen.findByRole('dialog', { name: 'Subject folder' }, { timeout: 3000 })
  const file = new File(['hello'], 'Notes.md')
  Object.defineProperties(file, {
    slice: { value: () => ({ arrayBuffer: async () => new TextEncoder().encode('hello').buffer }) },
  })
  await user.upload(await within(dialog).findByLabelText(/Drop files here/), file)
  expect(await screen.findByText(/Not saved · The disk is busy/)).toBeVisible()
  // The failed add did not register the copied file as saved.
  expect(folder.copy).toHaveBeenCalledOnce()
  fail = false
  await user.click(screen.getByRole('button', { name: 'Retry save' }))
  await waitFor(() => expect(screen.queryByText(/Not saved/)).toBeNull())
})

test('a failed folder organize sets the save failure and keeps it through typing until a later save succeeds', async () => {
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: newSubject('hook', 'Hook'), revision: 1 }),
    save: async (_data, revision) => revision + 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
    folder: {
      status: async () => '/course',
      manage: vi.fn(async () => null),
      stage: vi.fn(async () => {}),
      copy: vi.fn(async () => ({ path: 'x', size: 1, stamp: 'x' })),
      organize: vi.fn(async () => {
        throw Error('The folder moved.')
      }),
      warning: () => undefined,
    },
  }
  const { result } = renderHook(() =>
    useSubject({ data: newSubject('hook', 'Hook'), revision: 1 }, port, new Map()),
  )
  let caught: unknown
  await act(async () => {
    try {
      await result.current.organize([{ folder: 'Lectures', files: [0] }])
    } catch (error) {
      caught = error
    }
  })
  expect(caught).toBeInstanceOf(Error)
  expect(result.current.status).toBe('Not saved')
  expect(result.current.saveError).toBe('The folder moved.')
  await act(async () => {
    result.current.edit({ name: 'Typing' })
  })
  expect(result.current.status).toBe('Not saved')
  expect(result.current.saveError).toBe('The folder moved.')
  await act(async () => {
    await result.current.flush()
  })
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.saveError).toBe('')
})

const checkpointBeat = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'MSE by hand',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Compute MSE for SSE = 84 and n - p = 2.',
          answerExpr: '42',
          why: 'MSE = SSE / (n - p).',
        },
      ],
    },
  ],
})

function beatWithSuggestions(): Subject {
  let data = newSubject('stats', 'Statistics')
  data = addModule(data, createActivityModule('beat-1', checkpointBeat, 10, [], 'agent', undefined, 0, { role: 'primary' }))
  const intro = data.threads[0]!.entries[0]!
  return {
    ...data,
    threads: data.threads.map((thread) =>
      thread.id === data.active
        ? { ...thread, entries: [{ ...intro, tool: checkpointBeat, work: { ...blankWork, beat: { stage: 0 } } }] }
        : thread,
    ),
    bank: [
      bankEntry.parse({
        id: 'b-kept',
        kind: 'formula',
        title: 'MSE',
        body: 'MSE = SSE / (n - p)',
        source: { kind: 'learner', label: 'Typed it in' },
        status: 'confirmed',
        by: 'learner',
        createdAt: 2,
        updatedAt: 2,
      }),
      bankEntry.parse({
        id: 'b-suggested',
        kind: 'rule',
        title: 'MSE rule of thumb',
        body: 'The MSE usually lands under 5 here.',
        source: { kind: 'teacher', label: 'From the teacher' },
        status: 'unverified',
        by: 'teacher',
        createdAt: 1,
        updatedAt: 1,
      }),
    ],
  }
}

test('a suggested Bank result is named Suggested and reveals while a checkpoint is open without counting as help', async () => {
  const user = userEvent.setup()
  const { saved } = room(beatWithSuggestions())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }, { timeout: 3000 }))
  const row = await screen.findByRole('button', { name: /Open MSE rule of thumb in Bank.*Suggested/ }, { timeout: 3000 })
  await user.click(row)
  const bankSearch = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = bankSearch.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE rule of thumb' }, { timeout: 3000 })
  expect(article).toBeVisible()
  expect(within(article).getByRole('button', { name: 'MSE rule of thumb' })).toHaveAttribute('aria-expanded', 'true')
  expect(within(module).queryByText(/No matches/)).toBeNull()
  await waitFor(() => expect(saved.mock.calls.length).toBeGreaterThan(0), { timeout: 3000 })
  const live = saved.mock.calls.at(-1)![0]
  expect(live.pendingHelp).toBeUndefined()
  expect(live.bank?.find((item) => item.id === 'b-suggested')?.status).toBe('unverified')
})

async function openChatLog(user: ReturnType<typeof userEvent.setup>) {
  const toggle = screen.queryByRole('button', { name: 'Chat log' })
  if (toggle && toggle.getAttribute('aria-pressed') === 'false') await user.click(toggle)
}

test('History lists teacher-turn saved changes and History Undo updates the chat chip', async () => {
  const user = userEvent.setup()
  const data = changeMain(newSubject('s1', 'Calculus'), {
    entries: [localEntry(starter(true)[0])],
    current: 0,
  })
  const teach = vi.fn<StudioPort['teach']>(
    async () =>
      JSON.stringify({
        text: 'Noted the final.',
        overview: { kind: 'exam', title: 'Final', dates: [{ label: 'Final', date: '2026-12-18' }] },
      }),
  )
  const { saved } = room(data, { preview: async (share) => share.focus, teach })
  await openChatLog(user)
  await user.type(screen.getByLabelText('Ask the teacher'), 'My final is Friday{Enter}')
  expect(await screen.findByText('Saved to overview')).toBeVisible()
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview?.title).toBe('Final'))
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'History' }, { timeout: 3000 }))
  expect(await screen.findByText('Saved to overview')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview).toBeUndefined())
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await screen.findByRole('button', { name: 'Chat log' })
  await openChatLog(user)
  expect(screen.queryByText('Saved to overview')).toBeNull()
})

test('Undo on a chat chip removes the same change from Library History', async () => {
  const user = userEvent.setup()
  const data = changeMain(newSubject('s1', 'Calculus'), {
    entries: [localEntry(starter(true)[0])],
    current: 0,
  })
  const teach = vi.fn<StudioPort['teach']>(
    async () =>
      JSON.stringify({
        text: 'Noted the midterm.',
        overview: { kind: 'exam', title: 'Midterm', dates: [{ label: 'Midterm', date: '2026-12-19' }] },
      }),
  )
  const { saved } = room(data, { preview: async (share) => share.focus, teach })
  await openChatLog(user)
  await user.type(screen.getByLabelText('Ask the teacher'), 'My midterm is Saturday{Enter}')
  const chip = (await screen.findByText('Saved to overview')).closest('.saved-chip') as HTMLElement
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview?.title).toBe('Midterm'))
  await user.click(within(chip).getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview).toBeUndefined())
  expect(screen.queryByText('Saved to overview')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'History' }, { timeout: 3000 }))
  expect(await screen.findByRole('heading', { name: 'History' }, { timeout: 3000 })).toBeVisible()
  expect(screen.queryByText('Saved to overview')).toBeNull()
})

function scrollSubject(): Subject {
  const data = changeMain(newSubject('s1', 'Calculus'), {
    entries: [localEntry(starter(true)[0])],
    current: 0,
  })
  data.threads.push({
    id: 'old',
    name: 'Earlier work',
    draft: '',
    current: 0,
    entries: [
      {
        ...localEntry(starter(true)[1]),
        insight: { title: 'Impulse as area', body: '$J = F\\Delta t$.' },
      },
    ],
  })
  return data
}

test('Continue here from Library stores the real board scroll position', async () => {
  const user = userEvent.setup()
  const { saved } = room(scrollSubject())
  const board = document.querySelector<HTMLElement>('.study-board')
  expect(board).toBeTruthy()
  board!.scrollTop = 240
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'History' }, { timeout: 3000 }))
  const reference = (await screen.findByRole('heading', { name: 'Impulse as area' }, { timeout: 3000 })).closest('.reference') as HTMLElement
  await user.click(within(reference).getByRole('button', { name: /Continue here/ }))
  await waitFor(
    () => {
      const latest = saved.mock.calls.at(-1)?.[0] as Subject | undefined
      expect(latest?.threads.find((thread) => thread.returnTo)?.returnTo?.scroll).toBe(240)
    },
    { timeout: 3000 },
  )
})

test('the Bank tells the learner when the list is truncated and search narrows it', async () => {
  const user = userEvent.setup()
  const bank = Array.from({ length: 201 }, (_, i) =>
    entry({ id: 'b' + i, title: 'Entry ' + i, body: 'x = ' + i, createdAt: i, updatedAt: i }),
  )
  room({ ...newSubject('s1', 'Statistics'), bank })
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }, { timeout: 3000 }))
  expect(await screen.findByText('Showing 200 of 201 — search to find the rest', undefined, { timeout: 3000 })).toBeVisible()
  const search = screen.getByRole('searchbox', { name: 'Search library' })
  await user.type(search, 'Entry 200')
  expect(screen.queryByText(/Showing 200 of 201/)).toBeNull()
})

test('a folder sync warning is visible on the files button and inside the folder view', async () => {
  const user = userEvent.setup()
  const folder: NonNullable<StudioPort['folder']> = {
    status: async () => null,
    manage: vi.fn(async () => null),
    stage: vi.fn(async () => {}),
    copy: vi.fn(async () => ({ path: 'x', size: 1, stamp: 'x' })),
    warning: () => 'A file changed on disk.',
  }
  room(newSubject('s1', 'Calculus'), { folder })
  const files = await screen.findByRole('button', { name: /Add materials.*Check sync/ })
  expect(files).toBeVisible()
  await user.click(files)
  expect(await screen.findByText('Check sync: A file changed on disk.', undefined, { timeout: 3000 })).toBeVisible()
})


test('selecting one of two same-titled Bank entries reveals the chosen entry id', async () => {
  const user = userEvent.setup()
  const bank = [
    entry({ id: 'newer', title: 'Shared formula', body: 'a = 1', createdAt: 2, updatedAt: 2 }),
    entry({ id: 'older', title: 'Shared formula', body: 'a = 2', createdAt: 1, updatedAt: 1 }),
  ]
  room({ ...newSubject('s1', 'Statistics'), bank })
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }, { timeout: 3000 }))
  const rows = await screen.findAllByRole('button', { name: 'Open Shared formula in Bank' }, { timeout: 3000 })
  await user.click(rows[1]!)
  const bankSearch = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = bankSearch.closest('[data-tile-id]') as HTMLElement
  await waitFor(() =>
    expect(module.querySelector('.bank-module-entry.is-flash')?.getAttribute('data-bank-entry-id')).toBe('older'),
  )
  expect(within(module).getAllByRole('article', { name: 'Shared formula' })).toHaveLength(2)
})
