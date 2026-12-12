import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { test, expect, vi } from 'vitest'
import { Shell } from '../src/ui/Shell'
import { newSubject, starter, localEntry, mainThread } from '../src/app'
import type { StudioPort, Subject } from '../src/contracts'

function enter(initial?: Subject, folder?: StudioPort['folder'], stored?: string) {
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
  }
  render(<Shell mode="local" studio={port} />)
  const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
  const create = async () => {
    await click('New subject')
    await user.type(screen.getByLabelText('Subject name'), 'MATH 2552')
    expect(screen.queryByLabelText(/Exam date|Goal/)).toBeNull()
    await click('Create subject')
    await screen.findByText(/What would you like/)
  }
  const ask = async (text: string) => {
    await user.type(screen.getByLabelText('Ask the teacher'), text)
    await click('Send')
  }
  return { user, teach, click, create, ask, cancel, saved: () => saved! }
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
  await click('Continue')
  await create()
  expect(screen.queryByText(/What factor turns/)).toBeNull()
  expect(screen.queryByLabelText('New thread')).toBeNull()
  await user.type(screen.getByLabelText('Ask the teacher'), 'First order equations')
  await user.click(screen.getByText('More'))
  await click('Preview message')
  await click('Go back')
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
  await click(/Revisit Solve/)
  await click('Close')
  await click('Progress')
  await click('List')
  await click('Continue')
  expect(screen.getByLabelText('Your reasoning')).toHaveValue('a function')
  expect(screen.getByText('Reveal step')).toBeVisible()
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
  await click('Continue')
  await user.type(screen.getByLabelText('Your reasoning'), 'product rule')
  await click('Reveal step')
  await click('Next')
  await user.type(screen.getByLabelText('Your reasoning'), 'integration constant')
  await click('Back')
  expect(screen.getByLabelText('Your reasoning')).toHaveValue('product rule')
  await user.click(screen.getByText('More'))
  await user.selectOptions(screen.getByLabelText('Open a local activity'), 'ode')
  expect(screen.getByRole('img', { name: /Solution from 1/ })).toBeVisible()
  await user.type(screen.getByLabelText('Ask the teacher'), 'my draft')
  await click('Topics')
  await click(/Geometry/)
  await user.click(screen.getByText(/How does the cutoff/, { selector: 'summary .math-copy' }))
  expect(screen.getByText(/old draft/)).toBeVisible()
  await click('Artifacts')
  await click('Uploads')
  await click(/Notes.md/)
  expect(await screen.findByText('Part one')).toBeVisible()
  await click('Close')
  await click('Created in Manywise')
  await click(/Solve y/)
  await user.type(screen.getByLabelText('Your reasoning'), 'scratch only')
  await click('Close')
  await click('Learn')
  expect(screen.getByRole('img')).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('my draft')
  await click(/Solve y/)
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
  finish('late answer')
  await waitFor(() => expect(cancel).toHaveBeenCalledOnce())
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
  await screen.findByText('Predict decay')
  expect(screen.getByRole('img')).toBeVisible()
  await click('Start this step')
  await user.click(screen.getByLabelText('−1 ± 2i'))
  await click('Compare answer')
  await click('Plan my next step')
  expect((screen.getByLabelText('Ask the teacher') as HTMLTextAreaElement).value).toContain('−1 ± 2i')
  await click('Artifacts')
  await click(/Which initial values/)
  await click('Close')
  await click('Learn')
  expect(screen.getByLabelText('−1 ± 2i')).toBeChecked()
  expect(teach).toHaveBeenCalledTimes(2)
})

test('an older subject can start calibration without sharing or discarding the old exercise', async () => {
  const initial = newSubject('one', 'Math')
  initial.topics = ['Legacy path']
  Object.assign(mainThread(initial), {
    name: initial.topics[0],
    draft: 'my draft',
    entries: [localEntry(starter(true)[0])],
  })
  const { click, teach } = enter(initial)
  await click('Math')
  await click('Plan with my teacher')
  expect(screen.getByText(/What would you like/)).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('my draft')
  expect(screen.queryByText('Workbench')).toBeNull()
  await click('Artifacts')
  await click(/Solve y/)
  expect(screen.getByText(/What factor turns/)).toBeVisible()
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
  await click('Subject folder')
  await click('Choose folder')
  await click('Add 1 file')
  await screen.findByText(/1 file added/)
  expect(saved().sources[0]?.disk).toEqual(file)
  await click('Apply edits')
  expect(await screen.findByText('Predict the slope.')).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('keep this')
  expect(teach).not.toHaveBeenCalled()
  await user.click(screen.getByText('More'))
  await click('Preview message')
  expect(await screen.findByText(/consult 1 subject file/)).toBeVisible()
  teach.mockResolvedValueOnce('Think about the sign.')
  await click('Send to Antigravity')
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
  await user.click(screen.getByText(/Notes.pdf ·/))
  await click('Remove source')
  await click(/Remove from app/)
  await click('Close')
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
  await click('Subject folder')
  await click('Add 2 files')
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
  expect(await screen.findByRole('status')).toHaveTextContent('Thinking')
  expect(screen.getByRole('button', { name: 'Stop reply' })).toHaveTextContent(/Thinking.*Stop/)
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
  await click(/Solve y′/)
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
  const disk = { path: 'Manywise/Uploads/Notes.md', stamp: 'x', size: 5 }
  const organize = vi.fn(async () => ({
    data: {
      ...saved(),
      sources: saved().sources.map((s) => ({
        ...s,
        disk: { ...disk, path: 'Manywise/Uploads/Lectures/Notes.md' },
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
  await click('Choose folder')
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
  await screen.findByText('Start with the direction.')
  expect(teach.mock.calls[0]![0]).toMatchObject({ folder: true, refs: [] })
  expect(organize).toHaveBeenCalledWith('m', 4, [{ folder: 'Lectures', files: [0] }])
  expect(mainThread(saved()).draft).toBe('')
  expect(mainThread(saved()).entries.at(-1)?.question).toBe('unsent')
  expect(saved().sources[0]?.disk?.path).toBe('Manywise/Uploads/Lectures/Notes.md')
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
  expect(screen.getByRole('alert')).toHaveTextContent(/One file is missing or changed.*Subject folder/)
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
  expect(await screen.findByRole('button', { name: 'Plan together' })).toBeVisible()
  await click('Topics')
  await click('Artifacts')
  await click(/Solve y/)
  await user.keyboard('{Escape}')
  expect(cancel).not.toHaveBeenCalled()
  // jsdom does not synthesize the native dialog cancel event.
  if (screen.queryByRole('dialog')) await click('Close')
  expect(teach).toHaveBeenCalledOnce()
  await click('Learn')
  await user.type(screen.getByLabelText('Your reasoning'), 'product')
  await click('Reveal step')
  await click('Next')
  await user.type(screen.getByLabelText('Ask the teacher'), 'My next question')
  await click('Artifacts')
  const search = screen.getByLabelText('Search artifacts')
  await user.type(search, 'Solve')
  await waitFor(() => expect(mainThread(saved()).entries[0]!.work.index).toBe(1))
  finish(JSON.stringify({ text: 'Consider this graph.', tool: starter(true)[1] }))
  await waitFor(() => expect(mainThread(saved()).entries).toHaveLength(2))
  expect(search).toHaveFocus()
  expect(search).toHaveValue('Solve')
  await click('Learn')
  expect(screen.getByText('Consider this graph.')).toBeVisible()
  expect(screen.getByText('When you asked · Step 1')).toBeVisible()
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
  render(<Shell mode="local" studio={port} />)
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
    { id: 'n', name: 'Notes.md', disk: { path: 'Manywise/Uploads/Notes.md', size: 10, stamp: '1' } },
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
                  disk: { ...data.sources[0]!.disk!, path: 'Manywise/Uploads/Math/Notes.md' },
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
  expect(saved().sources[0]?.disk?.path).toBe('Manywise/Uploads/Math/Notes.md')
})

test('personal study draws each graph and diagram locally and preserves work across stock and pane changes', async () => {
  const { user, click, teach } = enter(newSubject('calculus', 'Calculus'))
  expect(screen.getByText('Blueprint')).toHaveAttribute('aria-pressed', 'true')
  await click('Calculus')
  const field = screen.getByLabelText('Ask the teacher')
  await user.type(field, 'Keep this question')
  for (const kind of ['plot', 'binomial', 'poisson', 'exponential', 'ode', 'diagram']) {
    await user.click(screen.getByText('More'))
    await user.selectOptions(screen.getByLabelText('Open a local activity'), kind)
    expect(screen.getByRole('img')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Drawing controls' })).toBeVisible()
    await click('Redraw')
    if (kind === 'ode') {
      const initial = screen.getByLabelText('Initial y(0)')
      await user.clear(initial)
      await user.type(initial, '5')
      await click('Hide workbench')
      expect(screen.queryByRole('img')).toBeNull()
      await click('Switch to light mode')
      await click('Show workbench')
      expect(screen.getByLabelText('Initial y(0)')).toHaveValue(5)
    }
  }
  expect(field).toHaveValue('Keep this question')
  expect(teach).not.toHaveBeenCalled()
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
      await click('Open workbench')
      expect(await screen.findByRole('button', { name: 'Back to chat' })).toHaveFocus()
      await user.type(screen.getByLabelText('Your reasoning'), 'My attempt')
      await click('Back to chat')
      await user.type(screen.getByLabelText('Ask the teacher'), 'Use a graph')
      expect(screen.getByRole('button', { name: 'Steer' })).toBeEnabled()
      await click('Open workbench')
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

test('opening a folder keeps its tab color and dismissing Appearance leaves a pending turn alone', async () => {
  const { user, click, teach, ask, cancel } = enter(newSubject('math', 'Calculus'))
  expect(screen.getByText('Blueprint')).toHaveAttribute('aria-pressed', 'true')
  const folder = await screen.findByRole('button', { name: 'Calculus' })
  const color = folder.dataset.folder
  expect(color).toBeTruthy()
  await user.click(folder)
  expect(screen.getByRole('main')).toHaveAttribute('data-folder', color)
  teach.mockImplementation(() => new Promise(() => {}))
  await ask('How does the slope change?')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  await click('Appearance')
  await user.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Appearance' })).toHaveFocus()
  expect(cancel).not.toHaveBeenCalled()
  await click('Stop')
  expect(cancel).toHaveBeenCalledOnce()
})

test.each(['Preview message', 'Add materials'])(
  'leaving %s cannot redirect the next Enter from Subjects to Send',
  async (action) => {
    const { user, click, teach, saved } = enter(newSubject('math', 'Calculus'))
    await click('Calculus')
    const draft = screen.getByLabelText('Ask the teacher')
    await user.type(draft, 'Keep this private')
    if (action === 'Preview message') await user.click(screen.getByText('More'))
    await click(action)
    await screen.findByRole('dialog')
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    try {
      await click(action === 'Preview message' ? 'Go back' : 'Close')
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
  },
)
