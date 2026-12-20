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
import { SubjectLibrary } from '../src/ui/SubjectLibrary'
import { Shell } from '../src/ui/Shell'
import { SubjectFolder } from '../src/ui/SubjectFolder'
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

test('Library has one search over files, notes, bank, saved items and History, with a tab for each', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  expect(await screen.findByRole('heading', { name: 'Library' }, { timeout: 3000 })).toBeVisible()
  const search = screen.getByRole('searchbox', { name: 'Search library' })
  const filters = within(screen.getByRole('group', { name: 'Library sections' })).getAllByRole('button')
  expect(filters.map((b) => b.textContent)).toEqual(['All', 'Files', 'Notes', 'Bank', 'Saved', 'History'])
  expect(screen.queryByRole('region', { name: 'Private tools' })).toBeNull()
  expect(screen.getAllByRole('searchbox')).toHaveLength(1)
  expect(screen.getByRole('heading', { name: 'History' })).toBeVisible()
  expect(screen.getByText('Everything you closed, removed or changed. Undo works until you close this subject.')).toBeVisible()
  expect(screen.getByText('1 file · uploads to read here')).toBeVisible()
  expect(screen.getByText('⌘S keeps a card here · open it to practise again')).toBeVisible()
  expect(screen.getByText('Closed cards and changes · Undo')).toBeVisible()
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
  expect(screen.getByRole('button', { name: 'Open MSE in Library' })).toBeVisible()
  // Switching section keeps what the learner typed. A bank entry is found through the
  // Library search, not duplicated into Saved.
  await user.click(screen.getByRole('button', { name: 'Saved' }))
  expect(screen.getByRole('searchbox', { name: 'Search library' })).toHaveValue('mse')
  expect(screen.queryByRole('heading', { name: 'History' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Open MSE in Library' })).toBeNull()
  expect(screen.queryByText('MSE', { selector: '.math-copy' })).toBeNull()
})

test('expanding a Bank result shows its math inline and Open on desk reveals it by entry id', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }, { timeout: 3000 }))
  const search = await screen.findByRole('searchbox', { name: 'Search library' }, { timeout: 3000 })
  await user.type(search, 'mse')
  const row = screen.getByRole('button', { name: 'Open MSE in Library' })
  await user.click(row)
  expect(row).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('heading', { name: 'Library' })).toBeVisible()
  expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull()
  const inline = document.querySelector<HTMLElement>('[data-bank-entry-id="b1"] .library-bank-detail')!
  expect(inline).toBeVisible()
  expect(within(inline).getByText('MSE = SSE / (n - p)')).toBeVisible()
  await user.click(within(inline).getByRole('button', { name: 'Open on desk' }))
  const bankSearch = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  expect(bankSearch).toHaveValue('')
  const module = bankSearch.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' }, { timeout: 3000 })
  expect(article).toBeVisible()
  expect(within(article).getByRole('button', { name: 'MSE' })).toHaveAttribute('aria-expanded', 'true')
  expect(article).toHaveAttribute('data-bank-entry-id', 'b1')
})

test('duplicate-titled Bank rows expand exactly their own entry inline', async () => {
  const user = userEvent.setup()
  const bank = [
    entry({ id: 'newer', title: 'Shared formula', body: '$a = 1$', createdAt: 2, updatedAt: 2 }),
    entry({ id: 'older', title: 'Shared formula', body: '$a = 2$', createdAt: 1, updatedAt: 1 }),
  ]
  room({ ...newSubject('s1', 'Statistics'), bank })
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }, { timeout: 3000 }))
  const rows = await screen.findAllByRole('button', { name: 'Open Shared formula in Library' }, { timeout: 3000 })
  await user.click(rows[1]!)
  expect(rows[0]).toHaveAttribute('aria-expanded', 'false')
  expect(rows[1]).toHaveAttribute('aria-expanded', 'true')
  expect(document.querySelector('[data-bank-entry-id="newer"] .library-bank-detail')).toBeNull()
  const inline = document.querySelector<HTMLElement>('[data-bank-entry-id="older"] .library-bank-detail')!
  expect(inline).toBeVisible()
  expect(inline.querySelector('.katex')).not.toBeNull()
  expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull()
})

test('expanding a confirmed Bank row inline reports one read, ignores suggestions and does not open the desk', async () => {
  const user = userEvent.setup()
  const onRead = vi.fn()
  const onReveal = vi.fn()
  const confirmed = entry({ id: 'confirmed', title: 'Kept fact', status: 'confirmed' })
  const suggested = entry({ id: 'suggested', title: 'Suggested fact', status: 'unverified' })
  const data = { ...newSubject('s1', 'Statistics'), bank: [confirmed, suggested] }
  render(
    <SubjectLibrary
      port={{ findMaterials: async () => [], readMaterial: async () => [] } as never}
      data={data}
      busy={false}
      section="bank"
      onSection={vi.fn()}
      changes={[]}
      onUndoChange={vi.fn()}
      onRevealBankEntry={onReveal}
      onReadBankEntry={onRead}
      onOpenSaved={vi.fn()}
      onRenameSaved={vi.fn()}
      onRemoveSaved={vi.fn()}
      onOpenModule={vi.fn()}
      onDeleteModule={vi.fn()}
      onSaveModule={vi.fn()}
      onOpenPage={vi.fn()}
      onWriteAnnotation={vi.fn()}
    />,
  )
  const kept = screen.getByRole('button', { name: 'Open Kept fact in Library' })
  await user.click(kept)
  expect(onRead).toHaveBeenCalledTimes(1)
  expect(onRead).toHaveBeenCalledWith(confirmed)
  expect(onReveal).not.toHaveBeenCalled()
  await user.click(kept)
  expect(onRead).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Open Suggested fact in Library · Suggested' }))
  expect(onRead).toHaveBeenCalledTimes(1)
  await user.click(kept)
  const inline = document.querySelector<HTMLElement>('[data-bank-entry-id="confirmed"] .library-bank-detail')!
  await user.click(within(inline).getByRole('button', { name: 'Open on desk' }))
  expect(onReveal).toHaveBeenCalledTimes(1)
  expect(onReveal).toHaveBeenCalledWith(confirmed)
  expect(onRead).toHaveBeenCalledTimes(2)
})

test('/library opens the Library on All', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/library{Enter}')
  expect(await screen.findByRole('heading', { name: 'Library' }, { timeout: 3000 })).toBeVisible()
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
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

test('a failed folder organize keeps its failure through typing and the next save succeeds without retrying it', async () => {
  const initial = newSubject('hook', 'Hook')
  initial.sources = [
    { id: 'n', name: 'Notes.md', disk: { path: 'Prentis/Uploads/Notes.md', size: 1, stamp: 'x' } },
  ]
  const organize = vi.fn().mockRejectedValueOnce(Error('The folder moved.'))
  const save = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: initial, revision: 1 }),
    save,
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
      organize,
      warning: () => undefined,
    },
  }
  const { result } = renderHook(() =>
    useSubject({ data: initial, revision: 1 }, port, new Map()),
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
  expect(result.current.data.sources[0]?.disk?.path).toBe('Prentis/Uploads/Notes.md')
  await act(async () => {
    result.current.edit({ name: 'Typing' })
  })
  expect(result.current.status).toBe('Not saved')
  expect(result.current.saveError).toBe('The folder moved.')
  await act(async () => {
    expect(await result.current.flush()).toBe(2)
  })
  expect(organize).toHaveBeenCalledTimes(1)
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.saveError).toBe('')
  expect(result.current.data.sources[0]?.disk?.path).toBe('Prentis/Uploads/Notes.md')
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[0]?.[0].name).toBe('Typing')
})

test('a permanently failing organize does not block later edits, uploads or folder manage', async () => {
  const initial = newSubject('blocked', 'Blocked')
  initial.sources = [
    { id: 'n', name: 'Notes.md', disk: { path: 'Prentis/Uploads/Notes.md', size: 1, stamp: 'x' } },
  ]
  const organize = vi.fn().mockRejectedValue(Error('The folder is gone.'))
  const manage = vi.fn(async () => ({ root: '/course', revision: 1, files: [], edits: [], warnings: [] }))
  const save = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const folder: NonNullable<StudioPort['folder']> = {
    status: async () => '/course',
    manage,
    stage: vi.fn(async () => {}),
    copy: vi.fn(async () => ({ path: 'x', size: 1, stamp: 'x' })),
    organize,
    warning: () => undefined,
  }
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: initial, revision: 1 }),
    save,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
    folder,
  }
  const { result } = renderHook(() =>
    useSubject({ data: initial, revision: 1 }, port, new Map()),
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
  expect(result.current.saveError).toBe('The folder is gone.')
  await act(async () => {
    result.current.edit({ name: 'Typing' })
    expect(await result.current.flush()).toBe(2)
  })
  expect(save.mock.calls[0]?.[0].name).toBe('Typing')
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.saveError).toBe('')
  await act(async () => {
    await result.current.addFiles([{ path: 'Prentis/Uploads/Second.md', size: 2, stamp: 'y' }])
  })
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.data.sources).toHaveLength(2)
  expect(save).toHaveBeenCalledTimes(2)
  expect(save.mock.calls[1]?.[0].sources).toHaveLength(2)
  render(
    <SubjectFolder
      data={result.current.data}
      folder={folder}
      root="/course"
      setRoot={() => {}}
      flush={result.current.flush}
      apply={async () => {}}
      addFiles={result.current.addFiles}
      close={() => {}}
    />,
  )
  await waitFor(() => expect(manage).toHaveBeenCalledWith('blocked', 'refresh'))
  expect(await screen.findByText(/Up to date · 2 files/)).toBeVisible()
  expect(save).toHaveBeenCalledTimes(2)
})

test('calling organize again after the folder recovers files the uploads', async () => {
  const initial = newSubject('recover', 'Recover')
  initial.sources = [
    { id: 'n', name: 'Notes.md', disk: { path: 'Prentis/Uploads/Notes.md', size: 1, stamp: 'x' } },
  ]
  const organize = vi
    .fn()
    .mockRejectedValueOnce(Error('The folder moved.'))
    .mockImplementationOnce(async (_id: string, revision: number) => ({
      revision: revision + 1,
      data: {
        ...initial,
        sources: [
          {
            ...initial.sources[0]!,
            disk: { ...initial.sources[0]!.disk!, path: 'Prentis/Uploads/Lectures/Notes.md' },
          },
        ],
      },
    }))
  const save = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: initial, revision: 1 }),
    save,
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
      organize,
      warning: () => undefined,
    },
  }
  const { result } = renderHook(() =>
    useSubject({ data: initial, revision: 1 }, port, new Map()),
  )
  await act(async () => {
    await expect(result.current.organize([{ folder: 'Lectures', files: [0] }])).rejects.toThrow('The folder moved.')
  })
  expect(result.current.status).toBe('Not saved')
  await act(async () => {
    await result.current.organize([{ folder: 'Lectures', files: [0] }])
  })
  expect(organize).toHaveBeenCalledTimes(2)
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.saveError).toBe('')
  expect(result.current.journal.revision).toBe(2)
  expect(result.current.data.sources[0]?.disk?.path).toBe('Prentis/Uploads/Lectures/Notes.md')
  expect(save).not.toHaveBeenCalled()
})

test('removing a source while organize is in flight preserves and saves the removal', async () => {
  const initial = newSubject('flight', 'In flight')
  initial.sources = [
    { id: 'n', name: 'Notes.md', disk: { path: 'Prentis/Uploads/Notes.md', size: 1, stamp: 'x' } },
  ]
  let finish!: () => void
  const organize = vi.fn(
    (_id: string, revision: number) =>
      new Promise<{ data: Subject; revision: number }>((resolve) => {
        finish = () =>
          resolve({
            revision: revision + 1,
            data: {
              ...initial,
              sources: [
                {
                  ...initial.sources[0]!,
                  disk: { ...initial.sources[0]!.disk!, path: 'Prentis/Uploads/Lectures/Notes.md' },
                },
              ],
            },
          })
      }),
  )
  const save = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: initial, revision: 1 }),
    save,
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
      organize,
      warning: () => undefined,
    },
  }
  const { result } = renderHook(() =>
    useSubject({ data: initial, revision: 1 }, port, new Map()),
  )
  let pending!: Promise<void>
  await act(async () => {
    pending = result.current.organize([{ folder: 'Lectures', files: [0] }])
    await Promise.resolve()
  })
  expect(organize).toHaveBeenCalledWith('flight', 1, [{ folder: 'Lectures', files: [0] }])
  await act(async () => {
    result.current.edit({ sources: [] })
  })
  await act(async () => {
    finish()
    await pending
  })
  expect(result.current.data.sources).toEqual([])
  expect(result.current.journal.saved.sources).toEqual([])
  expect(result.current.data).toBe(result.current.journal.saved)
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[0]?.[0].sources).toEqual([])
  expect(save.mock.calls[0]?.[1]).toBe(2)
  expect(result.current.journal.revision).toBe(3)
  expect(result.current.status).toBe('Saved locally')
})

test('failed addFiles keeps the files pending in memory and Retry saves them', async () => {
  const initial = newSubject('uploads', 'Uploads')
  let fail = true
  let saved: Subject | undefined
  const save = vi.fn(async (next: Subject, revision: number) => {
    if (fail) throw Error('The disk is busy.')
    saved = next
    return revision + 1
  })
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: initial, revision: 1 }),
    save,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
  const { result } = renderHook(() => useSubject({ data: initial, revision: 1 }, port, new Map()))
  const file = { path: 'Prentis/Uploads/Notes.md', size: 5, stamp: 'x' }
  let caught: unknown
  await act(async () => {
    try {
      await result.current.addFiles([file])
    } catch (error) {
      caught = error
    }
  })
  expect(caught).toBeInstanceOf(Error)
  expect(result.current.status).toBe('Not saved')
  expect(result.current.saveError).toBe('The disk is busy.')
  expect(result.current.data.sources).toHaveLength(1)
  expect(result.current.data.sources[0]?.disk?.path).toBe(file.path)
  fail = false
  await act(async () => {
    expect(await result.current.flush()).toBe(2)
  })
  expect(save).toHaveBeenCalledTimes(2)
  expect(saved?.sources).toHaveLength(1)
  expect(saved?.sources[0]?.disk?.path).toBe(file.path)
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.saveError).toBe('')
  expect(result.current.data.sources).toHaveLength(1)
})

test('a failed Retry keeps the alert, updates its detail and never shows a stale one', async () => {
  const initial = newSubject('retry', 'Retry')
  const save = vi
    .fn()
    .mockRejectedValueOnce(Error('The disk is busy.'))
    .mockRejectedValueOnce(new Error())
    .mockImplementationOnce(async (_data: Subject, revision: number) => revision + 1)
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: initial, revision: 1 }),
    save,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
  const { result } = renderHook(() => useSubject({ data: initial, revision: 1 }, port, new Map()))
  await act(async () => {
    result.current.edit({ name: 'Pending' })
    await result.current.flush()
  })
  expect(result.current.status).toBe('Not saved')
  expect(result.current.saveError).toBe('The disk is busy.')
  await act(async () => {
    expect(await result.current.flush()).toBeNull()
  })
  expect(result.current.status).toBe('Not saved')
  expect(result.current.saveError).toBe('Save failed.')
  await act(async () => {
    expect(await result.current.flush()).toBe(2)
  })
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.saveError).toBe('')
})

test('overlapping writes run one at a time and later edits settle into the latest save', async () => {
  const initial = newSubject('queue', 'Queue')
  const pending: Array<{ data: Subject; revision: number; resolve: (n: number) => void }> = []
  const save = vi.fn(
    (data: Subject, revision: number) =>
      new Promise<number>((resolve) => {
        pending.push({ data, revision, resolve })
      }),
  )
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data: initial, revision: 1 }),
    save,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
  const { result } = renderHook(() => useSubject({ data: initial, revision: 1 }, port, new Map()))
  let first!: Promise<number | null>
  let second!: Promise<number | null>
  act(() => {
    result.current.edit({ name: 'First' })
    first = result.current.flush()
  })
  expect(save).toHaveBeenCalledTimes(1)
  act(() => {
    result.current.edit({ name: 'Second' })
    second = result.current.flush()
  })
  expect(save).toHaveBeenCalledTimes(1)
  expect(pending[0]?.data.name).toBe('First')
  await act(async () => {
    pending[0]!.resolve(2)
    await Promise.resolve()
  })
  expect(save).toHaveBeenCalledTimes(2)
  expect(pending[1]?.data.name).toBe('Second')
  expect(pending[1]?.revision).toBe(2)
  await act(async () => {
    pending[1]!.resolve(3)
    await Promise.all([first, second])
  })
  expect(result.current.status).toBe('Saved locally')
  expect(result.current.saveError).toBe('')
  expect(result.current.journal.revision).toBe(3)
  expect(result.current.data.name).toBe('Second')
  expect(result.current.journal.saved.name).toBe('Second')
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
  const row = await screen.findByRole('button', { name: /Open MSE rule of thumb in Library.*Suggested/ }, { timeout: 3000 })
  await user.click(row)
  expect(row).toHaveAttribute('aria-expanded', 'true')
  expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull()
  const inline = document.querySelector<HTMLElement>('[data-bank-entry-id="b-suggested"] .library-bank-detail')!
  await user.click(within(inline).getByRole('button', { name: 'Open on desk' }))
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

test('an older overview Undo is refused after a later overview change, then newer and older undo in order', async () => {
  const user = userEvent.setup()
  const data = changeMain(newSubject('s1', 'Calculus'), {
    entries: [localEntry(starter(true)[0])],
    current: 0,
  })
  const teach = vi
    .fn<StudioPort['teach']>()
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Noted the first final.',
        overview: { kind: 'exam', title: 'First final', dates: [{ label: 'Final', date: '2026-12-18' }] },
      }),
    )
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Moved the final.',
        overview: { kind: 'exam', title: 'Second final', dates: [{ label: 'Final', date: '2026-12-20' }] },
      }),
    )
  const { saved } = room(data, { preview: async (share) => share.focus, teach })
  await openChatLog(user)
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, 'My final is Friday{Enter}')
  await screen.findByText('Noted the first final.')
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview?.title).toBe('First final'))
  await user.type(box, 'Move my final to Sunday{Enter}')
  await screen.findByText('Moved the final.')
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview?.title).toBe('Second final'))

  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'History' }, { timeout: 3000 }))
  const rows = await screen.findAllByText('Saved to overview')
  expect(rows).toHaveLength(2)
  // History lists the newest change first; the older Undo must not overwrite the newer final.
  const olderUndo = within(rows[1]!.closest('.module-history-row') as HTMLElement).getByRole('button', { name: 'Undo' })
  await user.click(olderUndo)
  expect(await screen.findByText('This changed again since. Undo the newer change first.')).toBeVisible()
  expect(saved.mock.calls.at(-1)?.[0].overview?.title).toBe('Second final')
  // Undoing the newer change leaves the first final in place, so both can be undone in order.
  const newerUndo = within(rows[0]!.closest('.module-history-row') as HTMLElement).getByRole('button', { name: 'Undo' })
  await user.click(newerUndo)
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview?.title).toBe('First final'))
  const remaining = await screen.findByText('Saved to overview')
  await user.click(within(remaining.closest('.module-history-row') as HTMLElement).getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved.mock.calls.at(-1)?.[0].overview).toBeUndefined())
})

test('closing a Bank card opened from Library focuses the board heading', async () => {
  const user = userEvent.setup()
  room(librarySubject())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }, { timeout: 3000 }))
  await user.click(await screen.findByRole('button', { name: 'Open MSE in Library' }))
  await user.click(within(document.querySelector('[data-bank-entry-id="b1"] .library-bank-detail') as HTMLElement).getByRole('button', { name: 'Open on desk' }))
  const bankSearch = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = bankSearch.closest('[data-tile-id]') as HTMLElement
  await user.keyboard('{Escape}{Escape}')
  await waitFor(() => expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull())
  expect(module.isConnected).toBe(false)
  const heading = await screen.findByRole('heading', { name: 'Differential equations' })
  await waitFor(() => expect(heading).toHaveFocus())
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
  expect(await screen.findByText('Showing 200 of 201. Search to find the rest.', undefined, { timeout: 3000 })).toBeVisible()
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
  const rows = await screen.findAllByRole('button', { name: 'Open Shared formula in Library' }, { timeout: 3000 })
  await user.click(rows[1]!)
  const inline = document.querySelector<HTMLElement>('[data-bank-entry-id="older"] .library-bank-detail')!
  await user.click(within(inline).getByRole('button', { name: 'Open on desk' }))
  const bankSearch = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = bankSearch.closest('[data-tile-id]') as HTMLElement
  await waitFor(() =>
    expect(module.querySelector('.bank-module-entry.is-flash')?.getAttribute('data-bank-entry-id')).toBe('older'),
  )
  expect(within(module).getAllByRole('article', { name: 'Shared formula' })).toHaveLength(2)
})
