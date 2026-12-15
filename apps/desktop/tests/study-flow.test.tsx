import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { test, expect, vi } from 'vitest'
import { Shell } from '../src/ui/Shell'
import { Sources } from '../src/ui/Sources'
import { SubjectFolder } from '../src/ui/SubjectFolder'
import { newSubject, starter, localEntry, mainThread, impulse } from '../src/app'
import { activity, type StudioPort, type Subject } from '../src/contracts'

function enter(initial?: Subject, folder?: StudioPort['folder'], stored?: string, extra: Partial<StudioPort> = {}) {
  const user = userEvent.setup()
  let saved = initial
  const teach = vi.fn<StudioPort['teach']>()
  const cancel = vi.fn(async () => {})
  const port: StudioPort = {
    folder,
    findMaterials: async () => [],
    readMaterial: async () => [{ page: 0, label: 'Part one', text: stored ?? 'Some text' }],
    list: async () => (saved ? [saved] : []),
    load: async () => ({ data: saved!, revision: 3 }),
    save: async (s, r) => {
      saved = s
      return r + 1
    },
    setup: async () => 'ready',
    preview: async (share) => share.focus,
    teach,
    cancel,
    ...extra,
  }
  const { unmount } = render(<Shell mode="local" studio={port} />)
  const click = async (name: string | RegExp, options?: { timeout: number }) =>
    user.click(await screen.findByRole('button', { name }, options))
  const create = async () => {
    await click('New subject')
    await user.type(screen.getByLabelText('Subject name'), 'STAT 100')
    expect(screen.queryByLabelText(/Exam date|Goal/)).toBeNull()
    await click('Create subject')
    await screen.findByText(/What would you like/)
  }
  const ask = async (text: string) => {
    await user.type(screen.getByLabelText('Ask the teacher'), text)
    await click('Send')
  }
  return { user, teach, click, create, ask, cancel, unmount, saved: () => saved! }
}

test('connect, calibrate, start one lesson, and ask a side question without revealing or branching', async () => {
  const { user, teach, click, create, ask, saved } = enter()
  teach
    .mockResolvedValueOnce(JSON.stringify({ text: 'Which part feels unfamiliar?' }))
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Try a first-order problem.',
        plan: {
          outcome: 'Solve linear equations',
          reason: 'Start with the product rule.',
          next: 1,
          steps: [{ topic: 'Integrating factors', task: 'Find the multiplier', minutes: 5 }],
        },
        tool: starter(true)[0],
      }),
    )
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Look for the product rule.',
        recall: { key: 'activity-0-2', reason: 'Check the first example.' },
      }),
    )
  await click('Set up my teacher')
  await user.selectOptions(screen.getByLabelText('Model'), 'gemini-4-carbon-medium')
  await click('Check connection')
  await click('Continue', { timeout: 3000 })
  await create()
  expect(screen.queryByText(/What factor turns/)).toBeNull()
  expect(screen.queryByLabelText('New thread')).toBeNull()
  await user.type(screen.getByLabelText('Ask the teacher'), 'First order equations')
  expect(teach).not.toHaveBeenCalled()
  await click('Send')
  expect(await screen.findByText('Which part feels unfamiliar?')).toBeVisible()
  expect(teach.mock.calls[0]![0].model).toBe('gemini-4-carbon-medium')
  await ask('Integrating factors')
  expect(await screen.findByText('Find the multiplier')).toBeVisible()
  expect(screen.queryByText(/What factor turns/)).toBeNull()
  await click('Start this step')
  await user.type(screen.getByLabelText('Your reasoning'), 'a function')
  await ask('What is a factor?')
  expect(await screen.findByText('Look for the product rule.')).toBeVisible()
  expect(screen.getByText(/What factor turns/)).toBeVisible()
  // A recall invitation waits in History, not in the teacher's bubble.
  const history = screen.queryByRole('button', { name: 'Chat log' })
  if (history) await user.click(history)
  await click(/Revisit Solve/)
  await click('Close', { timeout: 3000 })
  if (history) await click('Chat log')
  await click('Progress')
  await click('List', { timeout: 3000 })
  await click('Continue', { timeout: 3000 })
  expect(screen.getByLabelText('Your reasoning')).toHaveValue('a function')
  expect(screen.getByText('Show step')).toBeVisible()
  await waitFor(() => expect(mainThread(saved()).entries).toHaveLength(4))
  expect(saved().threads).toHaveLength(1)
  expect(teach).toHaveBeenCalledTimes(3)
})

test('legacy activity, old thread, uploads, draft and step survive review without a request', async () => {
  const initial = newSubject('one', 'Legacy subject')
  initial.topics = ['First-order equations', 'Geometry']
  initial.sources = [{ id: 'file', name: 'Notes.md', count: 1, gaps: 0 }]
  Object.assign(mainThread(initial), { name: initial.topics[0], entries: [localEntry(starter(true)[0])] })
  initial.threads.push({
    id: 'old',
    name: 'Geometry',
    draft: 'old draft',
    entries: [localEntry(starter(false)[0])],
    current: 0,
  })
  const { user, click, teach } = enter(initial)
  await click('Legacy subject')
  await click('Continue', { timeout: 3000 })
  await user.type(screen.getByLabelText('Your reasoning'), 'product rule')
  await click('Show step')
  await click('Next')
  await user.type(screen.getByLabelText('Your reasoning'), 'integration constant')
  await click('Back')
  expect(screen.getByLabelText('Your reasoning')).toHaveValue('product rule')
  await user.type(screen.getByLabelText('Ask the teacher'), 'my draft')
  await click('Progress')
  await user.click(screen.getAllByRole('button', { name: /Geometry/ }).find((b) => b.classList.contains('topic-link'))!)
  await user.click(screen.getByText(/How does the cutoff/, { selector: 'summary .math-copy' }))
  expect(screen.getByText(/old draft/)).toBeVisible()
  await click('Library')
  await click('Files', { timeout: 3000 })
  await click(/Notes.md/, { timeout: 3000 })
  expect(await screen.findByText('Part one')).toBeVisible()
  await click('Close', { timeout: 3000 })
  await click('Progress')
  const topicButton = screen.getAllByRole('button', { name: /First-order equations/ }).find((b) => b.classList.contains('topic-link'))
  await user.click(topicButton!)
  const item = (await screen.findAllByText(/Solve y/))
    .map((el) => el.closest('.history-record'))
    .find(Boolean) as HTMLElement
  await user.click(within(item).getByRole('button', { name: 'Review activity' }))
  await user.type(within(screen.getByRole('dialog', { name: 'Review activity' })).getByLabelText('Your reasoning'), 'scratch only')
  await click('Close', { timeout: 3000 })
  await click('Learn')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('my draft')
  expect(screen.getByLabelText('Your reasoning')).toHaveValue('product rule')
  expect(teach).not.toHaveBeenCalled()
})

test('late reply cannot replace a draft after Stop', async () => {
  const { user, click, create, ask, teach, cancel } = enter()
  let finish!: (text: string) => void
  teach.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await click('Start offline')
  await create()
  await ask('Hint')
  await click('Stop')
  await user.type(screen.getByLabelText('Ask the teacher'), ' please')
  await act(async () => {
    finish('late answer')
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  expect(cancel).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('Hint please')
  expect(screen.queryByText('late answer')).toBeNull()
})

test('a revision keeps prior work, lets the learner revisit the old tool and ask for adaptive practice', async () => {
  const { user, click, create, ask, teach } = enter()
  const plan = {
    outcome: 'Read a graph',
    reason: 'Inspect the slope',
    steps: [{ topic: 'Slopes', task: 'Predict a change', minutes: 2 }],
    next: 1,
  }
  teach
    .mockResolvedValueOnce(JSON.stringify({ text: 'Start with the graph.', plan, tool: starter(true)[1] }))
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Let’s do one check.',
        plan: { ...plan, steps: [{ topic: 'Roots', task: 'Predict decay', minutes: 3 }] },
        tool: starter(true)[2],
      }),
    )
  await click('Start offline')
  await create()
  await ask('I know calculus. Start now.')
  await click('Start this step')
  await ask('Shorten this and move to roots')
  // A path revision while learning applies at once, so there is no second Start.
  expect(await screen.findByText('Which roots give a decaying oscillation?')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Start this step' })).toBeNull()
  await user.click(screen.getByLabelText('−1 ± 2i'))
  await click('Show step')
  teach.mockResolvedValueOnce('Great, next up is damping.')
  await click('Next exercise')
  await screen.findByText('Great, next up is damping.')
  expect(teach).toHaveBeenCalledTimes(3)
  await click('Library')
  await click('History', { timeout: 3000 })
  const oldRow = (await screen.findAllByText('Which initial values give a decreasing solution?', undefined, { timeout: 3000 }))
    .map((node) => node.closest('.module-history-row'))
    .find(Boolean) as HTMLElement
  await user.click(within(oldRow).getByRole('button', { name: /^(Open|Focus)$/ }))
  expect(await screen.findByRole('article', { name: 'Which initial values give a decreasing solution?' })).toBeVisible()
  await click('Close Which initial values give a decreasing solution?')
  await click('Learn')
  expect(await screen.findByLabelText('−1 ± 2i')).toBeChecked()
})

test('an older subject can start calibration without sharing or discarding the old exercise', async () => {
  const initial = newSubject('one', 'Math')
  initial.topics = ['Legacy path']
  Object.assign(mainThread(initial), {
    name: initial.topics[0],
    draft: 'my draft',
    entries: [localEntry(starter(true)[0])],
  })
  const { user, click, teach } = enter(initial)
  await click('Math')
  await click('Plan with my teacher')
  expect(screen.getByText(/What would you like/)).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('my draft')
  expect(screen.queryByText('Workbench')).toBeNull()
  await click('Library')
  await click('History', { timeout: 3000 })
  const ref = (await screen.findByRole('heading', { name: /Solve y/ }, { timeout: 3000 })).closest('.reference') as HTMLElement
  await user.click(within(ref).getByRole('button', { name: 'Review activity' }))
  expect(
    within(screen.getByRole('dialog', { name: 'Review activity' })).getByText(/What factor turns/),
  ).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
})

test('link a course, reference a selected file, review a lesson and inspect automatic context', async () => {
  const initial = newSubject('m', 'Math course')
  mainThread(initial).draft = 'keep this'
  const file = { path: 'Week 1/Notes.md', stamp: '1', size: 5 }
  const edits = [
    { path: 'Inbox/test.json', body: JSON.stringify({ text: 'Predict the slope.', tool: starter(true)[1] }) },
  ]
  let linked = false
  const { user, click, saved, teach } = enter(initial, {
    status: async () => (linked ? '/course' : null),
    manage: async (_, action) => {
      if (action === 'link') linked = true
      if (!linked) return null
      return {
        root: '/course',
        files: saved().sources.length ? [] : [file],
        edits,
        revision: saved().sources.length ? 4 : 3,
        warnings: [],
      }
    },
    copy: vi.fn(),
    stage: vi.fn(),
    warning: () => undefined,
  })
  await click('Math course')
  await click('Add materials')
  await click('Choose folder', { timeout: 3000 })
  await click('Add 1 file', { timeout: 3000 })
  await screen.findByText(/1 file added/)
  expect(saved().sources[0]?.disk).toEqual(file)
  await click('Apply edits', { timeout: 3000 })
  expect(await screen.findByText('Predict the slope.')).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('keep this')
  expect(teach).not.toHaveBeenCalled()
  teach.mockResolvedValueOnce('Think about the sign.')
  await click('Send')
  await screen.findByText('Think about the sign.')
  expect(teach.mock.calls[0]![0].folder).toBe(true)
  expect(screen.queryByLabelText(/Subject files/)).toBeNull()
})

test('chat uses registered files even before folder status resolves and stops after removal', async () => {
  const initial = newSubject('m', 'Linked course')
  initial.sources = [{ id: 'f', name: 'Notes.pdf', disk: { path: 'Notes.pdf', size: 35, stamp: 'a' } }]
  const { user, click, teach, ask } = enter(initial, {
    status: () => new Promise(() => {}),
    manage: vi.fn(),
    copy: vi.fn(),
    stage: vi.fn(),
    warning: vi.fn(),
  })
  await click('Linked course')
  expect(screen.queryByText(/Use files|Files on|Context & tools/)).toBeNull()
  expect(teach).not.toHaveBeenCalled()
  teach.mockResolvedValueOnce('You added Notes.pdf.').mockResolvedValueOnce('No files.')
  await user.type(screen.getByLabelText('Ask the teacher'), 'What files do you see?{Enter}')
  await screen.findByText('You added Notes.pdf.')
  expect(teach.mock.calls[0]![0].folder).toBe(true)
  await click(/1 file/)
  expect(screen.getByText('Notes.pdf')).toBeVisible()
  await click('Remove Notes.pdf')
  await click(/Remove from app/)
  await click('Close', { timeout: 3000 })
  await ask('And now?')
  await screen.findByText('No files.')
  expect(teach.mock.calls[1]![0].folder).toBeUndefined()
})

test('with files and no draft, one action starts planning through normal chat', async () => {
  const initial = newSubject('m', 'First lesson')
  initial.sources = [{ id: 'f', name: 'Notes.pdf', disk: { path: 'Notes.pdf', size: 35, stamp: 'a' } }]
  const { click, teach, saved } = enter(initial)
  teach.mockResolvedValue('Start with slope fields.')
  await click('First lesson')
  expect(screen.getByText(/Your teacher can use the file you added/)).toBeVisible()
  expect(screen.queryByText(/share something/)).toBeNull()
  await click('Plan my first lesson')
  await screen.findByText('Start with slope fields.')
  expect(teach.mock.calls[0]![0].folder).toBe(true)
  expect(mainThread(saved()).entries.at(-1)?.question).toMatch(/first lesson/)
})

test('raw files with the same name keep distinct paths and cannot inherit legacy citations', async () => {
  const initial = newSubject('m', 'Saved course')
  initial.sources = [{ id: 'old', name: 'Notes.md', count: 1, gaps: 0 }]
  const files = ['a', 'b'].map((path) => ({ path: path + '/Notes.md', stamp: path, size: 21 }))
  const { click, saved } = enter(
    initial,
    {
      status: async () => '/course',
      manage: async () => ({
        root: '/course',
        files: files.filter((f) => !saved().sources.some((s) => s.disk?.stamp === f.stamp)),
        edits: [],
        revision: 3,
        warnings: [],
      }),
      copy: vi.fn(),
      stage: vi.fn(),
      warning: () => undefined,
    },
    '# Part one\nSome text!',
  )
  await click('Saved course')
  await click('Add materials')
  await click('Add 2 files', { timeout: 3000 })
  await screen.findByText(/2 files added/)
  expect(saved().sources).toHaveLength(3)
  expect(saved().sources[0]).toEqual(initial.sources[0])
  expect(
    saved()
      .sources.slice(1)
      .map((s) => s.disk),
  ).toEqual(files)
})

test('Enter sends once, Shift Enter adds a line, and Escape stops a working teacher', async () => {
  const { user, click, create, teach, cancel } = enter()
  await click('Start offline')
  await create()
  teach.mockImplementation(() => new Promise(() => {}))
  const input = screen.getByLabelText('Ask the teacher')
  await user.type(input, 'A question{Shift>}{Enter}{/Shift}about slopes')
  expect(input).toHaveValue('A question\nabout slopes')
  expect(teach).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await screen.findByText('Thinking…')).toHaveAttribute('role', 'status')
  expect(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
  expect(screen.getByText(/A question about slopes/)).toBeVisible()
  expect(input).toHaveValue('')
  await user.keyboard('{Escape}')
  expect(cancel).toHaveBeenCalledOnce()
  expect(input).toHaveValue('A question\nabout slopes')
  expect(input).toHaveFocus()
})

test('a follow-up can switch the current activity while preserving earlier answers', async () => {
  const initial = newSubject('one', 'Calculus')
  mainThread(initial).entries = [localEntry(starter(true)[0])]
  const { user, click, teach, ask } = enter(initial)
  await click('Calculus')
  await user.type(screen.getByLabelText('Your reasoning'), 'a product')
  teach.mockResolvedValueOnce(
    JSON.stringify({ text: 'Try changing the starting height.', tool: starter(true)[1] }),
  )
  await ask('Can I see why it flattens out?')
  expect(await screen.findByRole('img', { name: /Solution from/ })).toBeVisible()
  expect(teach.mock.calls[0]![0].focus).toContain('product derivative')
  // Both tiles stay open side by side with the earlier tile's answer intact.
  expect(screen.getByLabelText('Your reasoning')).toHaveValue('a product')
})

test('reopened chats remember this session without pulling older conversations into the first send', async () => {
  const initial = newSubject('one', 'Algebra')
  mainThread(initial).entries.push(localEntry(starter(true)[0]))
  const { click, ask, teach } = enter(initial)
  await click('Algebra')
  teach.mockResolvedValueOnce('A line has a constant slope.').mockResolvedValueOnce('Yes.')
  await ask('What is a line?')
  await screen.findByText('A line has a constant slope.')
  expect(teach.mock.calls[0]![0].previous).toBe(false)
  await ask('Even if it is horizontal?')
  await screen.findByText('Yes.')
  expect(teach.mock.calls[1]![0]).toMatchObject({ previous: true, since: 2 })
})

test('materials require a destination and can organize a course without replacing an unsent draft', async () => {
  const data = newSubject('m', 'Math trial')
  mainThread(data).draft = 'unsent'
  let linked = false
  const disk = { path: 'Prentis/Uploads/Notes.md', stamp: 'x', size: 5 }
  const organize = vi.fn(async () => ({
    data: {
      ...saved(),
      sources: saved().sources.map((s) => ({
        ...s,
        disk: { ...disk, path: 'Prentis/Uploads/Lectures/Notes.md' },
      })),
    },
    revision: 5,
  }))
  const { user, click, teach, saved } = enter(data, {
    status: async () => (linked ? '/course' : null),
    manage: async () => {
      linked = true
      return { root: '/course', revision: 3, files: [], edits: [], warnings: [] }
    },
    stage: vi.fn(),
    copy: async () => disk,
    warning: () => undefined,
    organize,
  })
  await click('Math trial')
  await click('Add materials')
  expect(document.querySelector('input[type=file]')).toBeNull()
  await click('Choose folder', { timeout: 3000 })
  const file = new File(['hello'], 'Notes.md')
  Object.defineProperties(file, {
    text: { value: async () => 'hello' },
    slice: { value: () => ({ arrayBuffer: async () => new TextEncoder().encode('hello').buffer }) },
  })
  await user.upload(document.querySelector<HTMLInputElement>('input[type=file]')!, file)
  await screen.findByText(/1 of 1 saved/)
  expect(teach).not.toHaveBeenCalled()
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Start with the direction.',
      groups: [{ folder: 'Lectures', files: [0] }],
      tool: starter(true)[1],
    }),
  )
  expect(screen.queryByText(/Organize & plan|Ask about files/)).toBeNull()
  await click('Done')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('unsent')
  await click('Send')
  await screen.findByRole('article', { name: /Which initial values give a decreasing solution/i })
  expect(teach.mock.calls[0]![0]).toMatchObject({ folder: true, refs: [] })
  expect(organize).toHaveBeenCalledWith('m', 4, [{ folder: 'Lectures', files: [0] }])
  expect(mainThread(saved()).draft).toBe('')
  expect(mainThread(saved()).entries.at(-1)?.question).toBe('unsent')
  expect(saved().sources[0]?.disk?.path).toBe('Prentis/Uploads/Lectures/Notes.md')
})

function uploadFile(name = 'Notes.md') {
  const file = new File(['hello'], name)
  Object.defineProperties(file, {
    slice: { value: () => ({ arrayBuffer: async () => new TextEncoder().encode('hello').buffer }) },
  })
  return file
}

function uploadPort(folder: NonNullable<StudioPort['folder']>): StudioPort {
  return {
    folder,
    list: async () => [],
    load: async () => ({ data: newSubject('u', 'Uploads'), revision: 1 }),
    save: async (_data, revision) => revision + 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready',
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  }
}

test('Course materials cannot close while an upload copies and aborts its controller on unmount', async () => {
  const user = userEvent.setup()
  let finish!: (file: { path: string; size: number; stamp: string }) => void
  const copy = vi.fn(
    () =>
      new Promise<{ path: string; size: number; stamp: string }>((resolve) => {
        finish = resolve
      }),
  )
  const folder: NonNullable<StudioPort['folder']> = {
    status: async () => null,
    manage: vi.fn(async () => null),
    stage: vi.fn(async () => {}),
    copy,
    warning: () => undefined,
  }
  const close = vi.fn()
  const abort = vi.spyOn(AbortController.prototype, 'abort')
  try {
    const view = render(
      <Sources
        subjectId="u"
        port={uploadPort(folder)}
        sources={[]}
        refs={[]}
        linked
        chooseFolder={async () => {}}
        addFiles={vi.fn(async () => {})}
        save={() => {}}
        select={() => {}}
        close={close}
      />,
    )
    await user.upload(screen.getByLabelText(/Drop files here/), uploadFile())
    expect(await screen.findByText(/Uploading 1 file/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(close).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Course materials' })).toBeVisible()
    view.unmount()
    expect(abort).toHaveBeenCalled()
    finish({ path: 'Prentis/Uploads/Notes.md', size: 5, stamp: 'x' })
    await act(async () => {
      await Promise.resolve()
    })
  } finally {
    abort.mockRestore()
  }
})

test('Subject folder includes the embedded upload busy state in its close guard', async () => {
  const user = userEvent.setup()
  let finish!: (file: { path: string; size: number; stamp: string }) => void
  const copy = vi.fn(
    () =>
      new Promise<{ path: string; size: number; stamp: string }>((resolve) => {
        finish = resolve
      }),
  )
  const folder: NonNullable<StudioPort['folder']> = {
    status: async () => null,
    manage: vi.fn(async () => null),
    stage: vi.fn(async () => {}),
    copy,
    warning: () => undefined,
  }
  const close = vi.fn()
  const data: Subject = {
    ...newSubject('u', 'Uploads'),
    sources: [{ id: 'old', name: 'Old.pdf', disk: { path: 'Prentis/Uploads/Old.pdf', size: 10, stamp: 'o' } }],
  }
  render(
    <SubjectFolder
      data={data}
      folder={folder}
      root={null}
      setRoot={() => {}}
      flush={async () => 1}
      apply={async () => {}}
      addFiles={vi.fn(async () => {})}
      close={close}
      port={uploadPort(folder)}
      materials={{ sources: [], refs: [], select: () => {}, save: () => {} }}
    />,
  )
  const dialog = screen.getByRole('dialog', { name: 'Subject folder' })
  await user.upload(within(dialog).getByLabelText(/Drop files here/), uploadFile())
  expect(await screen.findByText(/Uploading 1 file/)).toBeVisible()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(close).not.toHaveBeenCalled()
  expect(dialog).toBeVisible()
  finish({ path: 'Prentis/Uploads/Notes.md', size: 5, stamp: 'x' })
  await act(async () => {
    await Promise.resolve()
  })
  await waitFor(() => expect(screen.queryByText(/Uploading 1 file/)).toBeNull())
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(close).toHaveBeenCalledOnce()
})

test('Open folder resumes a draft and automatically includes files across visits', async () => {
  const data = newSubject('s', 'Statistics')
  mainThread(data).draft = 'Why this tail?'
  data.sources = [
    { id: 'lecture', name: 'Lecture.pdf', disk: { path: 'Lecture.pdf', size: 1000, stamp: 'abc' } },
  ]
  const folder = {
    open: vi.fn(async () => ({ data, revision: 3 })),
    status: async () => '/course',
    manage: vi.fn(),
    stage: vi.fn(),
    copy: vi.fn(),
    warning: vi.fn(),
  }
  const { click, teach, ask } = enter(undefined, folder)
  await click('Open folder')
  expect(await screen.findByLabelText('Ask the teacher')).toHaveValue('Why this tail?')
  expect(teach).not.toHaveBeenCalled()
  teach.mockResolvedValue('Look left.')
  expect(screen.queryByText(/Use files this session/)).toBeNull()
  await click('Send')
  await screen.findByText('Look left.')
  await ask('Why?')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(2))
  expect(teach.mock.calls.every(([scope]) => scope.folder)).toBe(true)
  await click('Subjects')
  await click('Open folder')
  await click('Send')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(3))
  expect(teach.mock.calls[2]![0].folder).toBe(true)
})

test('a changed file has a recovery path without blocking questions about the remaining files', async () => {
  const data = newSubject('s', 'Review')
  data.sources = ['Practice.pdf', 'Notes.pdf'].map((name, index) => ({
    id: 'doc' + index,
    name,
    disk: { path: name, size: 50, stamp: 's' + index },
  }))
  const { click, teach, ask } = enter(data, {
    status: async () => '/course',
    manage: vi.fn(),
    stage: vi.fn(),
    copy: vi.fn(),
    warning: vi.fn(),
    unavailable: () => 1,
  })
  teach.mockResolvedValue('Let’s use the practice exam.')
  await click('Review')
  await ask('Start my review')
  await screen.findByText('Let’s use the practice exam.')
  expect(screen.getByRole('alert')).toHaveTextContent(/One file is missing or changed.*files button at the bottom of the chat/)
  expect(screen.getByText(/1 of 2 files available/)).toBeVisible()
})

test('a working teacher leaves navigation, practice, and a new draft alone when the reply arrives', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { user, click, teach, ask, saved, cancel } = enter(data)
  let finish!: (answer: string) => void
  teach.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await click('Calculus')
  await ask('Help with the sign')
  await click('Progress')
  expect(await screen.findByRole('button', { name: 'Plan together' }, { timeout: 3000 })).toBeVisible()
  await click('Library')
  expect(await screen.findByRole('heading', { name: 'Library' }, { timeout: 3000 })).toBeVisible()
  await user.keyboard('{Meta>},{/Meta}')
  expect(await screen.findByRole('dialog', { name: 'Subject settings' }, { timeout: 3000 })).toBeVisible()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(cancel).not.toHaveBeenCalled()
  expect(teach).toHaveBeenCalledOnce()
  await click('Learn')
  await user.type(screen.getByLabelText('Your reasoning'), 'product')
  await click('Show step')
  await click('Next')
  await user.type(screen.getByLabelText('Ask the teacher'), 'My next question')
  await click('Library')
  const search = await screen.findByLabelText('Search library', undefined, { timeout: 3000 })
  await user.type(search, 'Solve')
  await waitFor(() => expect(mainThread(saved()).entries[0]!.work.index).toBe(1))
  finish(JSON.stringify({ text: 'Consider this graph.', tool: starter(true)[1] }))
  await waitFor(() => expect(mainThread(saved()).entries).toHaveLength(2))
  expect(search).toHaveFocus()
  expect(search).toHaveValue('Solve')
  await click('Learn')
  expect(screen.getByRole('article', { name: /Which initial values give a decreasing solution/i })).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('My next question')
  expect(screen.getByText('Step 2 of 3')).toBeVisible()
  expect(mainThread(saved()).entries[1]!.question).toBe('Help with the sign')
  expect(mainThread(saved()).draft).toBe('My next question')
})

test('Enter steers a pending answer with the original question, ignores late output and preserves the next draft', async () => {
  const { user, click, create, ask, teach, saved, cancel } = enter()
  let late!: (answer: string) => void
  let finish!: (answer: string) => void
  teach
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
  await click('Start offline')
  await create()
  await ask('Show the solution')
  const input = screen.getByLabelText('Ask the teacher')
  await user.type(input, 'Only a hint please')
  expect(screen.getByRole('button', { name: 'Steer' })).toBeEnabled()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(2))
  expect(cancel).toHaveBeenCalledOnce()
  expect(mainThread(saved()).draft).toContain('Show the solution')
  expect(mainThread(saved()).draft).toContain('Only a hint please')
  await user.type(input, 'Unsent')
  late('SPOILER')
  finish('Look at the sign.')
  await screen.findByText('Look at the sign.')
  expect(screen.queryByText('SPOILER')).toBeNull()
  expect(input).toHaveValue('Unsent')
  expect(input).toHaveFocus()
  expect(mainThread(saved()).entries).toHaveLength(2)
})

test('a pending turn survives a visit to Subjects and returns to the same conversation', async () => {
  const { click, teach, ask, saved } = enter(newSubject('one', 'Calculus'))
  let finish!: (answer: string) => void
  teach.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await click('Calculus')
  await ask('How about a quiz?')
  await click('Subjects')
  await screen.findByText('Your subjects')
  await click('Calculus')
  expect(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
  await click('Subjects')
  finish('One question coming up.')
  await waitFor(() => expect(mainThread(saved()).entries).toHaveLength(2))
  await click('Calculus')
  expect(await screen.findByText('One question coming up.')).toBeVisible()
  expect(teach).toHaveBeenCalledOnce()
})

test('stopping with a follow-up keeps both drafts and never sends the follow-up', async () => {
  const { click, user, ask, teach, saved } = enter(newSubject('a', 'Statistics'))
  teach.mockImplementationOnce(() => new Promise(() => {}))
  await click('Statistics')
  await ask('Draw a plot')
  await user.type(screen.getByLabelText('Ask the teacher'), 'Where is the mean?')
  await click('Stop')
  await click('Subjects')
  expect(mainThread(saved()).nextDraft).toBe('Where is the mean?')
  await click('Statistics')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('Where is the mean?')
  await click('Edit interrupted question')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('Draw a plot')
  expect(screen.getByText('Where is the mean?')).toBeVisible()
  expect(teach).toHaveBeenCalledOnce()
})

test('the background reply belongs to its own subject while another subject stays usable', async () => {
  const rows = [newSubject('a', 'Calculus'), newSubject('b', 'Statistics')]
  const user = userEvent.setup()
  let finish!: (text: string) => void
  const teach = vi.fn<StudioPort['teach']>(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const port: StudioPort = {
    list: async () => rows,
    load: async (id) => ({ data: rows.find((s) => s.id === id)!, revision: 1 }),
    save: async (data, r) => {
      rows[rows.findIndex((s) => s.id === data.id)] = data
      return r + 1
    },
    setup: async () => 'ready',
    preview: async () => '',
    teach,
    cancel: vi.fn(),
    findMaterials: async () => [],
    readMaterial: async () => [],
  }
  const { unmount } = render(<Shell mode="local" studio={port} />)
  const click = async (name: string) => user.click(await screen.findByRole('button', { name }))
  await click('Calculus')
  await user.type(screen.getByLabelText('Ask the teacher'), 'Show me an example{Enter}')
  await click('Subjects')
  await click('Statistics')
  const input = screen.getByLabelText('Ask the teacher')
  await user.type(input, 'A statistics draft{Enter}')
  expect(teach).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  finish('Calculus only')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled())
  expect(screen.queryByText('Calculus only')).toBeNull()
  expect(input).toHaveFocus()
  await click('Subjects')
  expect(screen.getByText('Reply ready')).toBeVisible()
  await click('Calculus')
  expect(screen.getByText('Calculus only')).toBeVisible()
  expect(mainThread(rows[1]!).draft).toBe('A statistics draft')
})

test('editing while uploads are being filed preserves the new draft and source paths', async () => {
  const data = newSubject('m', 'Linear algebra')
  data.sources = [
    { id: 'n', name: 'Notes.md', disk: { path: 'Prentis/Uploads/Notes.md', size: 10, stamp: '1' } },
  ]
  let complete!: () => void
  const { user, ask, click, teach, saved } = enter(data, {
    status: async () => '/course',
    manage: vi.fn(),
    stage: vi.fn(),
    copy: vi.fn(),
    warning: vi.fn(),
    organize: async (_, revision) =>
      new Promise((resolve) => {
        complete = () =>
          resolve({
            revision: revision + 1,
            data: {
              ...data,
              sources: [
                {
                  ...data.sources[0]!,
                  disk: { ...data.sources[0]!.disk!, path: 'Prentis/Uploads/Math/Notes.md' },
                },
              ],
            },
          })
      }),
  })
  teach.mockResolvedValue(JSON.stringify({ text: 'A hint.', groups: [{ folder: 'Math', files: [0] }] }))
  await click('Linear algebra')
  await ask('Help')
  await screen.findByText(/Filing uploaded copies/)
  await user.type(screen.getByLabelText('Ask the teacher'), 'My new question')
  complete()
  await screen.findByText('A hint.')
  expect(mainThread(saved()).draft).toBe('My new question')
  expect(saved().sources[0]?.disk?.path).toBe('Prentis/Uploads/Math/Notes.md')
})

test('personal study draws each graph and diagram locally and preserves work across stock and pane changes', async () => {
  const activities = [
    starter(false)[0]!,
    { kind: 'plot' as const, title: 'Binomial', family: 'binomial' as const, a: 10, b: 0.5, x: 3 },
    { kind: 'plot' as const, title: 'Poisson', family: 'poisson' as const, a: 4, b: 0, x: 2 },
    { kind: 'plot' as const, title: 'Exponential', family: 'exponential' as const, a: 2, b: 0, x: 0.5 },
    starter(true)[1]!,
    starter(false)[4]!,
  ]
  for (const act of activities) {
    const data = newSubject('calculus', 'Calculus')
    mainThread(data).entries = [localEntry(act)]
    const { user, click, teach, unmount } = enter(data)
    if (act === activities[0]) expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    await click('Calculus')
    const field = screen.getByLabelText('Ask the teacher')
    await user.type(field, 'Keep this question')
    expect(screen.getByRole('img')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Drawing controls' })).toBeVisible()
    await click('Redraw')
    if (act.kind === 'ode') {
      const initial = screen.getByLabelText('Initial y(0)')
      await user.clear(initial)
      await user.type(initial, '5')
      await click('Chat log')
      expect(screen.queryByRole('img')).toBeNull()
      await user.keyboard('{Meta>},{/Meta}')
      const dialog = await screen.findByRole('dialog', { name: 'Subject settings' }, { timeout: 3000 })
      await user.click(within(dialog).getByRole('button', { name: 'Paper' }))
      await user.keyboard('{Escape}')
      await click('Chat log')
      expect(screen.getByLabelText('Initial y(0)')).toHaveValue(5)
    }
    expect(field).toHaveValue('Keep this question')
    expect(teach).not.toHaveBeenCalled()
    unmount()
  }
})

test.each(['Stop reply', 'Escape'])(
  'narrow personal study returns to the draft after %s from an activity',
  async (action) => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private measure: ResizeObserverCallback) {}
        observe() {
          this.measure([{ contentRect: { width: 520 } } as ResizeObserverEntry], {} as ResizeObserver)
        }
        disconnect() {}
      },
    )
    try {
      const data = newSubject('math', 'Calculus')
      mainThread(data).entries = [localEntry(starter(true)[0])]
      const { user, click, teach, ask, cancel } = enter(data)
      teach.mockImplementation(() => new Promise(() => {}))
      await click('Calculus')
      await ask('Help me')
      await waitFor(() => expect(teach).toHaveBeenCalledOnce())
      await click('Chat log')
      expect(await screen.findByRole('button', { name: 'Chat log' })).toHaveFocus()
      await click('Chat log')
      await user.type(screen.getByLabelText('Your reasoning'), 'My attempt')
      await click('Chat log')
      await user.type(screen.getByLabelText('Ask the teacher'), 'Use a graph')
      expect(screen.getByRole('button', { name: 'Steer' })).toBeEnabled()
      await click('Chat log')
      expect(screen.getByLabelText('Your reasoning')).toHaveValue('My attempt')
      if (action === 'Escape') await user.keyboard('{Escape}')
      else await click('Stop reply')
      expect(cancel).toHaveBeenCalled()
      await waitFor(() => expect(screen.getByLabelText('Ask the teacher')).toHaveFocus())
      expect(screen.getByLabelText('Ask the teacher')).toBeVisible()
      expect(screen.getByLabelText('Ask the teacher')).toHaveValue('Use a graph')
      expect(teach).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  },
)

test('opening a folder keeps its tab color and dismissing Settings leaves a pending turn alone', async () => {
  const { user, click, teach, ask, cancel } = enter(newSubject('math', 'Calculus'))
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  const folder = await screen.findByRole('button', { name: 'Calculus' })
  const color = folder.dataset.folder
  expect(color).toBeTruthy()
  await user.click(folder)
  expect(screen.getByRole('main')).toHaveAttribute('data-folder', color)
  teach.mockImplementation(() => new Promise(() => {}))
  await ask('How does the slope change?')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  const composer = screen.getByLabelText('Ask the teacher')
  composer.focus()
  await user.keyboard('{Meta>},{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Subject settings' }, { timeout: 3000 })
  expect(within(dialog).getByRole('button', { name: 'Blueprint' })).toHaveAttribute('aria-pressed', 'true')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(composer).toHaveFocus()
  expect(cancel).not.toHaveBeenCalled()
  await click('Stop')
  expect(cancel).toHaveBeenCalledOnce()
})

test('leaving Add materials cannot redirect the next Enter from Subjects to Send', async () => {
  const { user, click, teach, saved } = enter(newSubject('math', 'Calculus'))
  await click('Calculus')
  const draft = screen.getByLabelText('Ask the teacher')
  await user.type(draft, 'Keep this private')
  await click('Add materials')
  await screen.findByRole('dialog', undefined, { timeout: 3000 })
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
  try {
    await click('Close', { timeout: 3000 })
    expect(draft).toHaveFocus()
    const subjects = screen.getByRole('button', { name: 'Subjects' })
    subjects.focus()
    frames.forEach((frame) => frame(0))
    expect(subjects).toHaveFocus()
    await user.keyboard('{Enter}')
    await screen.findByRole('button', { name: 'Calculus' })
    expect(teach).not.toHaveBeenCalled()
    expect(mainThread(saved()).draft).toBe('Keep this private')
  } finally {
    vi.unstubAllGlobals()
  }
})
test('a comparison adapts to local changes, switches format and can be dismissed or replayed offline', async () => {
  const data = newSubject('one', 'Probability')
  const plot = localEntry(starter(false)[0])
  plot.work = { ...plot.work, sample: 25 }
  mainThread(data).entries = [plot]
  const { user, click, teach, ask, saved } = enter(data)
  await click('Probability')
  teach
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Compare the widths.',
        explanation: { kind: 'compare', version: 1, sample: 100, label: 'Hold the mean fixed' },
      }),
    )
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Here is the calculation.',
        explanation: {
          kind: 'demonstrate',
          version: 1,
          label: 'Follow the variance',
          tool: {
            kind: 'steps',
            title: 'Average',
            steps: [{ ask: 'How do variances add?', why: 'Add them.' }],
          },
        },
      }),
    )
  await ask('Why does it shrink?')
  expect(await screen.findByText('Hold the mean fixed')).toBeVisible()
  const tiles = [...document.querySelectorAll<HTMLElement>('.module-tile')]
  expect(tiles).toHaveLength(2)
  const originalTile = tiles[0]!
  const comparisonTile = tiles[1]!
  expect(within(originalTile).getByLabelText('Sample n')).toHaveValue(25)
  const variation = within(comparisonTile).getByLabelText('Sample n')
  expect(variation).toHaveValue(100)
  await user.clear(variation)
  await user.type(variation, '64')
  // Original tile stays completely isolated at n = 25.
  expect(within(originalTile).getByLabelText('Sample n')).toHaveValue(25)
  await ask('Try another way')
  expect(await screen.findByText('How do variances add?')).toBeVisible()
  // Closing a tile is non-destructive; reopening from Notebook restores its exact state.
  await click('Close Hold the mean fixed')
  expect(document.querySelectorAll('.module-tile')).toHaveLength(2)
  await click('Library')
  // History lists both the closed card and its explanation; reopen the card.
  const row = (await screen.findAllByText('Hold the mean fixed', undefined, { timeout: 3000 }))
    .map((el) => el.closest('.module-history-row'))
    .find(Boolean) as HTMLElement
  await user.click(within(row).getByRole('button', { name: /Open/ }))
  expect(within(document.querySelector('[aria-label="Hold the mean fixed"]') as HTMLElement).getByLabelText('Sample n')).toHaveValue(64)
  expect(teach).toHaveBeenCalledTimes(2)
})

test('a private step stays intact when pointing, adjusting and including work', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { user, click, teach, ask } = enter(data)
  await click('Calculus')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Look at the derivative.',
      explanation: { kind: 'point', version: 1, target: 'step', label: 'Which product?' },
    }),
  )
  await user.type(screen.getByLabelText('Your reasoning'), 'private guess')
  await ask('Where?')
  expect(await screen.findByText('Which product?')).toBeVisible()
  expect(teach.mock.calls[0]![0].focus).not.toContain('private guess')
  const composer = screen.getByLabelText('Ask the teacher')
  await user.type(composer, 'What about x?')
  await click('Dismiss note')
  expect(screen.queryByText('Which product?')).toBeNull()
  await click('Include my work')
  expect(composer).toHaveValue('What about x?\n\nMy work: private guess')
  expect(screen.getByLabelText('Your reasoning')).toHaveValue('private guess')
  expect(teach).toHaveBeenCalledTimes(1)
})

test('text-only feedback and a rejected visual have recoverable keyboard paths', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { user, click, teach, ask } = enter(data)
  await click('Calculus')
  teach
    .mockResolvedValueOnce('A factor is a multiplier.')
    .mockResolvedValueOnce(JSON.stringify({ text: 'Same term.', tool: { kind: 'script' } }))
  await ask('What is a factor?')
  await screen.findByText('A factor is a multiplier.')
  const history = screen.queryByRole('button', { name: 'Chat log' })
  if (history) await user.click(history)
  screen.getByRole('button', { name: 'Try another way' }).focus()
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/Couldn’t show that example/)).toBeVisible()
  expect(screen.getByText('Same term.')).toBeVisible()
  expect(teach).toHaveBeenCalledTimes(2)
  if (history) await click('Chat log')
  expect(screen.getByText('Step 1 of 3')).toBeVisible()
})

test('choose a different initial value with the keyboard without changing the original equation', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[1])]
  const { click, teach, ask } = enter(data)
  await click('Calculus')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Look at both slopes.',
      explanation: { version: 1, kind: 'compare', initial: 5, label: 'Above or below?' },
    }),
  )
  await ask('What happens if I start higher?')
  const compTile = (await screen.findByText('Above or below?')).closest('.module-tile') as HTMLElement
  const origTile = document.querySelectorAll<HTMLElement>('.module-tile')[0]!
  expect(within(compTile).getByLabelText('Initial y(0)')).toHaveValue(5)
  expect(within(origTile).getByLabelText('Initial y(0)')).toHaveValue(1)
  await click('Close Above or below?')
  expect(document.querySelectorAll('.module-tile')).toHaveLength(1)
  expect(screen.getByLabelText('Initial y(0)')).toHaveValue(1)
})

test('the learner can share only the example response without replacing a quiz selection', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[2])]
  const { user, click, teach, ask } = enter(data)
  await click('Calculus')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Compare their signs.',
      explanation: {
        version: 1,
        kind: 'demonstrate',
        label: 'A simpler case',
        tool: {
          kind: 'quiz',
          title: 'What sign gives decay?',
          choices: ['Negative', 'Positive'],
          answer: 'Negative',
          why: 'The exponential shrinks.',
        },
      },
    }),
  )
  const original = screen.getByLabelText('1 ± 2i')
  await user.click(original)
  await ask('Why?')
  await user.click(await screen.findByLabelText('Negative'))
  expect(original).toBeChecked()
  expect(screen.getByLabelText('Negative')).toBeChecked()
  expect(teach).toHaveBeenCalledTimes(1)
})

test('Blueprint offers the explanation from compact chat and returns to the composer for refinement', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private measure: ResizeObserverCallback) {}
      observe() {
        this.measure([{ contentRect: { width: 520 } } as ResizeObserverEntry], {} as ResizeObserver)
      }
      disconnect() {}
    },
  )
  try {
    const data = newSubject('one', 'Probability')
    mainThread(data).entries = [localEntry(starter(false)[0])]
    const { click, teach, ask } = enter(data)
    await click('Probability')
    teach.mockResolvedValueOnce(
      JSON.stringify({
        text: 'Look at the widths.',
        explanation: { version: 1, kind: 'compare', sample: 25, label: 'Compare the curves' },
      }),
    )
    await ask('Why narrower?')
    expect(await screen.findByText('Compare the curves')).toBeVisible()
    expect(screen.getByLabelText('Ask the teacher')).toBeVisible()
    expect(document.querySelectorAll('.module-tile')).toHaveLength(2)
    expect(teach).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('a diagram reference opens the named node even on the second sheet', async () => {
  const data = newSubject('one', 'Probability')
  mainThread(data).entries = [localEntry(starter(false)[4])]
  const { click, teach, ask } = enter(data)
  await click('Probability')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Check the decision rule.',
      explanation: { version: 1, kind: 'point', target: 5, label: 'Which probability matters?' },
    }),
  )
  await ask('What is the last step?')
  expect(await screen.findByText('Which probability matters?')).toBeVisible()
  expect(screen.getByText('Compare the p-value with α')).toBeVisible()
  await click('Redraw')
  expect(teach).toHaveBeenCalledOnce()
})

test('a saved pointer stays anchored inside its module when moving on until dismissed', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { click, teach, ask } = enter(data)
  await click('Calculus')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Look for a product.',
      explanation: { version: 1, kind: 'point', target: 'step', label: 'Start here.' },
    }),
  )
  await ask('Which rule?')
  await screen.findByText('Start here.')
  await click('Show step')
  await click('Next')
  expect(screen.getByText('Start here.')).toBeVisible()
  expect(screen.getByText('Step 2 of 3')).toBeVisible()
  await click('Dismiss note')
  expect(screen.queryByText('Start here.')).toBeNull()
  expect(teach).toHaveBeenCalledOnce()
})

test('Guided Enter checks just this step and keeps the composer, retry and exercise intact', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { user, click, teach, saved } = enter(data)
  await click('Calculus')
  const draft = screen.getByLabelText('Ask the teacher')
  await user.type(draft, 'unsent question')
  const field = screen.getByLabelText('Your reasoning')
  teach.mockResolvedValueOnce(JSON.stringify({ text: 'Check the sign.', tool: starter(true)[2] }))
  await user.type(field, 'factor{Shift>}{Enter}{/Shift}exp(-2t){Enter}')
  await screen.findByLabelText('Step feedback')
  expect(screen.getByLabelText('Step feedback')).toHaveTextContent('Check the sign.')
  expect(teach.mock.calls[0]![0].check).toContain('factor\nexp(-2t)')
  expect(JSON.stringify(teach.mock.calls[0])).not.toMatch(/unsent question|Integrate both sides|We need/)
  expect(field).toHaveValue('factor\nexp(-2t)')
  expect(field).toHaveFocus()
  expect(draft).toHaveValue('unsent question')
  expect(screen.getByText('Step 1 of 3')).toBeVisible()
  // Exact local match confirms immediately without calling the teacher again.
  await user.clear(field)
  await user.type(field, 'exp(2t){Enter}')
  await waitFor(() => expect(screen.getByLabelText('Step feedback')).toHaveTextContent('Matches the key.'))
  expect(teach).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(mainThread(saved()).draft).toBe('unsent question'))
})

test('the example can submit its own answer without the private main answer', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { user, click, teach, ask } = enter(data)
  await click('Calculus')
  teach
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Try a smaller case.',
        explanation: {
          version: 1,
          kind: 'demonstrate',
          label: 'Notice the units',
          tool: starter(false)[1],
        },
      }),
    )
    .mockResolvedValueOnce('Check the denominator.')
  await user.type(screen.getByLabelText('Your reasoning'), 'private original')
  await ask('Why?')
  const demoTile = (await screen.findByText('Notice the units')).closest('.module-tile') as HTMLElement
  await user.type(within(demoTile).getByLabelText('Your reasoning'), '3/36{Enter}')
  expect(await within(demoTile).findByLabelText('Step feedback')).toHaveTextContent('Check the denominator.')
  expect(teach.mock.calls[1]![0].check).toContain('3/36')
  expect(teach.mock.calls[1]![0].focus).toContain('standard error')
  expect(JSON.stringify(teach.mock.calls[1])).not.toMatch(
    /private original|product derivative|critical value/,
  )
  const mainTile = document.querySelectorAll<HTMLElement>('.module-tile')[0]!
  expect(within(mainTile).getByLabelText('Your reasoning')).toHaveValue('private original')
})

test('independent checks and quiet exploration work offline without revealing the solution', async () => {
  const data = newSubject('one', 'Probability')
  mainThread(data).entries = [localEntry(starter(false)[2])]
  const { user, click, teach } = enter(data)
  await click('Probability')
  const mode = screen.getByLabelText('Practice mode')
  await user.selectOptions(mode, 'Independent')
  const input = screen.getByLabelText('Your reasoning')
  await user.type(input, '1/3{Enter}')
  expect(screen.getByLabelText('Step feedback')).toHaveTextContent(/Try again/)
  expect(input).not.toHaveAttribute('readonly')
  await user.clear(input)
  await user.type(input, '6/2{Enter}')
  expect(screen.getByLabelText('Step feedback')).toHaveTextContent(/Matches/)
  await user.selectOptions(mode, 'Explore')
  await user.type(input, '0{Enter}')
  expect(screen.queryByLabelText('Step feedback')).toBeNull()
  expect(teach).not.toHaveBeenCalled()
})

test('a linked canvas responds locally and only shares the visible slider setting', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(impulse)]
  const { user, click, teach, ask } = enter(data)
  await click('Calculus')
  const slider = screen.getByRole('slider', { name: 'Pulse width' })
  expect(screen.getByText('Area = 1')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Halve width' }))
  expect(slider).toHaveValue('0.5')
  expect(screen.getByText('Height = 2')).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
  teach.mockResolvedValueOnce('Look at the area.')
  await user.type(screen.getByLabelText('Your reasoning'), 'my private idea')
  await ask('What stays fixed?')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  expect(JSON.parse(teach.mock.calls[0]![0].focus).value).toBe(0.5)
  expect(teach.mock.calls[0]![0].focus).not.toMatch(/my private idea|why|check"/)
})

test('a scratch copy sends only its current setting and cannot redirect the main activity', async () => {
  const data = newSubject('one', 'Calculus')
  const thread = mainThread(data)
  thread.entries = [localEntry(starter(true)[0]), localEntry(starter(true)[1])]
  thread.draft = 'keep this private'
  const { click, user, teach, saved } = enter(data)
  await click('Calculus')
  await click('Library')
  await click('History', { timeout: 3000 })
  const ref = (await screen.findAllByText(/Which initial values/, undefined, { timeout: 3000 }))
    .map((el) => el.closest('.reference'))
    .find(Boolean) as HTMLElement
  await user.click(within(ref).getByRole('button', { name: 'Review activity' }))
  const field = screen.getByLabelText('Initial y(0)')
  await user.clear(field)
  await user.type(field, '5')
  expect(teach).not.toHaveBeenCalled()
  teach.mockResolvedValueOnce(
    JSON.stringify({ text: 'Look at the sign of the slope.', tool: starter(false)[2] }),
  )
  await click('Discuss this view')
  await waitFor(() => expect(screen.getByLabelText('Step feedback')).toHaveTextContent('sign of the slope'))
  expect(JSON.parse(teach.mock.calls[0]![0].focus)).toMatchObject({
    submission: 'review',
    parameters: [-2, 6, 5],
  })
  expect(JSON.stringify(teach.mock.calls[0])).not.toMatch(/private|product derivative/)
  await click('Close', { timeout: 3000 })
  await click('Learn')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('keep this private')
  expect(screen.getByText('Step 1 of 3')).toBeVisible()
  await waitFor(() => expect(mainThread(saved()).current).toBe(0))
})

test('editing during a guided check suppresses stale feedback and preserves a newer question', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { user, click, teach } = enter(data)
  let finish!: (s: string) => void
  teach.mockImplementationOnce(
    () =>
      new Promise((r) => {
        finish = r
      }),
  )
  await click('Calculus')
  const field = screen.getByLabelText('Your reasoning')
  await user.type(field, 'exp(-2t){Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  await user.clear(field)
  await user.type(field, 'exp(2t){Enter}')
  await user.type(screen.getByLabelText('Ask the teacher'), 'new question')
  finish(
    JSON.stringify({
      text: 'Old sign hint',
      explanation: { kind: 'point', version: 1, target: 'step', label: 'Earlier prompt' },
    }),
  )
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop reply' })).toBeNull())
  expect(screen.queryByLabelText('Step feedback')).toBeNull()
  expect(screen.queryByText('Earlier prompt')).toBeNull()
  expect(field).toHaveValue('exp(2t)')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('new question')
  expect(teach).toHaveBeenCalledOnce()
})

test('a teacher can invite the next step without exposing its solution, never automatically advance', async () => {
  const data = newSubject('one', 'Calculus')
  mainThread(data).entries = [localEntry(starter(true)[0])]
  const { user, click, teach } = enter(data)
  await click('Calculus')
  // Step 1 matches the local key immediately without calling the teacher.
  await user.type(screen.getByLabelText('Your reasoning'), 'exp(2t){Enter}')
  await waitFor(() => expect(screen.getByLabelText('Step feedback')).toHaveTextContent('Matches the key.'))
  expect(teach).not.toHaveBeenCalled()
  await click('Next step')
  expect(screen.getByText('Step 2 of 3')).toBeVisible()
  expect(screen.getByLabelText('Your reasoning')).toHaveFocus()
  // Step 2 has no local key; teacher reviews it and invites Step 3 without auto-advancing.
  teach.mockResolvedValueOnce(JSON.stringify({ text: 'Good choice. Now integrate.', move: 'continue' }))
  await user.type(screen.getByLabelText('Your reasoning'), 'd/dt(e^(2t)y) = 6e^(2t){Enter}')
  await waitFor(() => expect(screen.getByLabelText('Step feedback')).toHaveTextContent('Good choice'))
  expect(teach).toHaveBeenCalledOnce()
  await click('Next step')
  expect(screen.getByText('Step 3 of 3')).toBeVisible()
  await click('Back')
  expect(screen.getByText('Step 2 of 3')).toBeVisible()
  expect(screen.queryByText(/Choose/)).toBeNull()
})

test('selecting a diagram step is local until the learner shares that specific view', async () => {
  const data = newSubject('one', 'Probability')
  mainThread(data).entries = [localEntry(starter(false)[4])]
  const { click, teach } = enter(data)
  await click('Probability')
  await click('Check assumptions')
  expect(teach).not.toHaveBeenCalled()
  teach.mockResolvedValueOnce('Check independence.')
  await click('Discuss this view')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  expect(JSON.parse(teach.mock.calls[0]![0].focus).selectedNode).toBe(2)
  expect(teach.mock.calls[0]![0].check).toContain('Check assumptions')
})

test('stopping guided feedback preserves the answer and a retry cannot receive a stale hint', async () => {
  const data = newSubject('one', 'Probability')
  mainThread(data).entries = [localEntry(starter(false)[2])]
  const { click, teach, user, cancel } = enter(data)
  let finish!: (s: string) => void
  teach
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r
        }),
    )
    .mockResolvedValueOnce('New hint')
  await click('Probability')
  const field = screen.getByLabelText('Your reasoning')
  await user.type(field, '4{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  await click('Stop check')
  expect(cancel).toHaveBeenCalledOnce()
  expect(field).toHaveValue('4')
  await click('Send step')
  await waitFor(() => expect(screen.getByLabelText('Step feedback')).toHaveTextContent('New hint'))
  await act(async () => {
    finish('Stale hint')
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  expect(screen.getByLabelText('Step feedback')).toHaveTextContent('New hint')
  expect(screen.queryByText('Stale hint')).toBeNull()
})

const twoSteps = activity.parse({
  kind: 'steps',
  title: 'Difference of two means',
  steps: [
    { ask: 'Find the mean of $D$.', why: 'Subtract the means.', check: { value: 7 } },
    { ask: 'Find the SD of $D$.', why: 'Add the variances.', check: { value: 3.4641, tolerance: 0.002 } },
  ],
})
function keyedSubject() {
  const data = newSubject('one', 'Stats')
  mainThread(data).entries = [localEntry(twoSteps)]
  return data
}
const records = (data: Subject) => data.evidence ?? []

test('hint levels escalate and the third hides Hint', async () => {
  const { click, teach } = enter(keyedSubject())
  await click('Stats')
  teach.mockResolvedValue(JSON.stringify({ text: 'Think about what the means do.' }))
  await click('Hint')
  await click('Another hint')
  await click('Another hint')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(3))
  expect(teach.mock.calls.map((call) => JSON.parse(call[0].focus).hintLevel)).toEqual([1, 2, 3])
  expect(teach.mock.calls[0]![0].check).toBe('Give me a level 1 hint (of 3) for this step without revealing the answer.')
  await waitFor(() => expect(screen.queryByRole('button', { name: /^(Hint|Another hint)$/ })).toBeNull())
  expect(screen.getByRole('button', { name: 'Show step' })).toBeVisible()
  expect(screen.getByLabelText('Your reasoning')).toHaveFocus()
})

test('Show step records a reveal and later independence is blocked', async () => {
  const { user, click, saved } = enter(keyedSubject())
  await click('Stats')
  await click('Show step')
  expect(screen.getByRole('button', { name: /^Next/ })).toHaveFocus()
  await waitFor(() => expect(records(saved()).at(-1)).toMatchObject({ result: 'revealed', step: 0 }))
  await click('Reset')
  await user.type(screen.getByLabelText('Your reasoning'), '7{Enter}')
  await waitFor(() => expect(records(saved()).at(-1)).toMatchObject({ result: 'match', help: { revealed: true } }))
})

test('an Independent-mode local mismatch is recorded without calling teach', async () => {
  const { user, click, teach, saved } = enter(keyedSubject())
  await click('Stats')
  await user.selectOptions(screen.getByLabelText('Practice mode'), 'Independent')
  await user.type(screen.getByLabelText('Your reasoning'), '4{Enter}')
  await waitFor(() => expect(records(saved()).at(-1)).toMatchObject({ result: 'mismatch', keyed: true, step: 0 }))
  await user.keyboard('{Enter}')
  expect(records(saved()).filter((r) => r.result === 'mismatch')).toHaveLength(1)
  expect(teach).not.toHaveBeenCalled()
})

test('a Guided miss is recorded once and its feedback holds back a later answer', async () => {
  const { user, click, teach, saved } = enter(keyedSubject())
  await click('Stats')
  teach.mockResolvedValueOnce(JSON.stringify({ text: 'Not quite; later you will get 3.46.', move: 'retry' }))
  await user.type(screen.getByLabelText('Your reasoning'), '4{Enter}')
  await waitFor(() => expect(screen.getByLabelText('Step feedback')).toHaveTextContent('later you will get ▢.'))
  await waitFor(() => expect(records(saved()).filter((r) => r.result === 'mismatch')).toHaveLength(1))
})

test('a held walkthrough step offers Show anyway, which records a reveal', async () => {
  const { click, teach, saved } = enter(keyedSubject())
  await click('Stats')
  teach.mockResolvedValueOnce(
    JSON.stringify({
      text: 'Here is a nearby example.',
      walkthrough: {
        title: 'A nearby pair',
        steps: [
          { how: 'The mean difference is $20-14=6$.', why: 'Means subtract.' },
          { how: 'The SD is about 3.46.', why: 'Variances add.' },
        ],
      },
    }),
  )
  await click('Walk me through it')
  await click(/Next part/)
  expect(await screen.findByText('Hidden: this part would give away step 2.')).toBeVisible()
  expect(screen.queryByText('The SD is about 3.46.')).toBeNull()
  await click('Show anyway')
  expect(await screen.findByText('The SD is about 3.46.')).toBeVisible()
  await waitFor(() => expect(records(saved()).at(-1)).toMatchObject({ result: 'revealed', step: 1 }))
})

test('redacted hint text shows ▢ and Show anyway reveals the original', async () => {
  const { click, teach, saved } = enter(keyedSubject())
  await click('Stats')
  teach.mockResolvedValueOnce(JSON.stringify({ text: 'You will land near 3.46 later.' }))
  await click('Hint')
  expect(await screen.findByText('You will land near ▢ later.')).toBeVisible()
  await click('Show anyway')
  expect(await screen.findByText('You will land near 3.46 later.')).toBeVisible()
  await waitFor(() => expect(records(saved()).at(-1)).toMatchObject({ result: 'revealed', step: 1 }))
})

test('Next exercise appears only after the last step and sends request next', async () => {
  const { user, click, teach } = enter(keyedSubject())
  await click('Stats')
  expect(screen.queryByRole('button', { name: /Next exercise/ })).toBeNull()
  await user.type(screen.getByLabelText('Your reasoning'), '7{Enter}')
  await click(/Next step/)
  expect(screen.queryByRole('button', { name: /Next exercise/ })).toBeNull()
  await user.type(screen.getByLabelText('Your reasoning'), '3.4641{Enter}')
  expect(await screen.findByRole('button', { name: /Next exercise/ })).toBeVisible()
  expect(screen.queryByRole('button', { name: /^(Hint|Another hint)$/ })).toBeNull()
  teach.mockResolvedValueOnce(JSON.stringify({ text: 'Here is another one.' }))
  await click(/Next exercise/)
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  expect(JSON.parse(teach.mock.calls[0]![0].focus).request).toBe('next')
  expect(teach).toHaveBeenCalledOnce()
})

function pathSubject(): Subject {
  const data = newSubject('one', 'Stats')
  mainThread(data).entries = [{ ...localEntry(twoSteps), topicId: 'sampling' }, localEntry(starter(true)[1])]
  return {
    ...data,
    topics: ['Sampling', 'Intervals'],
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
}
function record(data: Subject, id: string, topicId: string, hint: number) {
  return {
    id,
    thread: mainThread(data).id,
    at: 1,
    day: '2026-12-11',
    topicId,
    board: 0,
    step: 0,
    task: '0123456789abcdef',
    result: 'match' as const,
    keyed: true,
    help: { hint, walkthrough: false, visual: false, revealed: false },
  }
}

test('overview shows the exam date and days left from a deadline-only subject', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 12, 9))
  try {
    const data = { ...pathSubject(), deadline: '2026-12-18' }
    const { click } = enter(data)
    await click('Stats')
    await click('Progress')
    const head = await screen.findByText(/Deadline 2026-12-18/, undefined, { timeout: 3000 })
    expect(head).toHaveTextContent('Deadline 2026-12-18 · 6 days left')
    // The countdown is a time estimate, so the clock-off choice hides it and its dot.
    expect(screen.getByText(/6 days left/)).toHaveAttribute('data-time')
    expect(screen.getByLabelText('Deadline')).toHaveValue('2026-12-18')
  } finally {
    vi.useRealTimers()
  }
})

test('editing a date in the overview saves without calling teach', async () => {
  const data = { ...pathSubject(), deadline: '2026-12-18' }
  const { click, teach, saved } = enter(data)
  await click('Stats')
  await click('Progress')
  fireEvent.change(await screen.findByLabelText('Deadline', undefined, { timeout: 3000 }), { target: { value: '2026-12-20' } })
  await waitFor(() => expect(saved().overview?.dates).toEqual([{ label: 'Deadline', date: '2026-12-20' }]))
  expect(teach).not.toHaveBeenCalled()
})

test('path keys show With help and Independent from evidence', async () => {
  const base = pathSubject()
  const data = { ...base, evidence: [record(base, 'r1', 'sampling', 0), record(base, 'r2', 'intervals', 1)] }
  const { click } = enter(data)
  await click('Stats')
  await click('Progress')
  const status = await screen.findByText('Up next · Independent', undefined, { timeout: 3000 })
  expect(status).toHaveTextContent('Up next · Independent · 20 min')
  expect(screen.getByText('With help')).toBeVisible()
})

test('Open on a come-back item unparks and opens its board in Learn', async () => {
  const base = pathSubject()
  mainThread(base).current = 1
  const data: Subject = {
    ...base,
    parked: [{ id: 'p1', thread: mainThread(base).id, board: 0, step: 1, topicId: 'sampling', reason: 'Stuck for now.', returnBy: '2026-12-14' }],
  }
  const { click, teach, saved } = enter(data)
  await click('Stats')
  await click('Progress')
  expect(await screen.findByText(/Stuck for now/, undefined, { timeout: 3000 })).toBeVisible()
  await click('Open')
  expect(await screen.findByText('Step 2 of 2')).toBeVisible()
  await waitFor(() => expect(saved().parked).toEqual([]))
  expect(mainThread(saved()).current).toBe(0)
  expect(teach).not.toHaveBeenCalled()
})

test('the profile modal removes a note through saveProfile', async () => {
  const saveProfile = vi.fn(async () => {})
  const loadProfile = async () => ({
    version: 1 as const,
    notes: [{ id: 'n1', text: 'Likes a worked example first', kind: 'said' as const, updated: 1 }],
  })
  const { click } = enter(pathSubject(), undefined, undefined, { loadProfile, saveProfile })
  await click('Stats')
  await click('Progress')
  await click('Your profile', { timeout: 3000 })
  expect(await screen.findByDisplayValue('Likes a worked example first')).toBeVisible()
  await click('Remove')
  await waitFor(() => expect(saveProfile).toHaveBeenCalledWith({ version: 1, notes: [] }))
  expect(await screen.findByText(/Nothing yet/)).toBeVisible()
})
