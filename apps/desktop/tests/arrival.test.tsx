import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { changeMain, localEntry, newSubject, starter } from '../src/app'
import { activity, subject, type StudioPort, type Subject } from '../src/contracts'
import * as motion from '../src/ui/assembly'
import { Shell } from '../src/ui/Shell'

const drawing = {
  kind: 'canvas',
  version: 1,
  title: 'Where does the shadow end?',
  control: { label: 'Hour', min: 0, max: 4, start: 1, step: 1 },
  blocks: [{ kind: 'sketch', label: 'Moving shadow', marks: [{ kind: 'dot', x: 80, y: 200, label: 'Tip', color: 'gold' }] }],
}

afterEach(() => vi.restoreAllMocks())

function open(data: Subject, reply: object, extra: Partial<StudioPort> = {}) {
  const user = userEvent.setup()
  const cancelBuild = vi.fn()
  const build = vi.spyOn(motion, 'assemble').mockReturnValue(cancelBuild)
  const teach = vi.fn<StudioPort['teach']>(async () => JSON.stringify(reply))
  const port: StudioPort = {
    list: async () => [data],
    load: async () => ({ data, revision: 1 }),
    save: async (s, r) => {
      data = subject.parse(s)
      return r + 1
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (s) => s.focus,
    teach,
    setup: async () => 'ready',
    cancel: async () => {},
    ...extra,
  }
  render(<Shell mode="local" studio={port} />)
  return { user, build, cancelBuild, teach, saved: () => data }
}

const announced = () => document.querySelector('.arrival-announce')!

test('the teacher builds a new tile once alongside existing tiles, announces its title, and leaves focus in the composer', async () => {
  const data = changeMain(newSubject('one', 'Science'), { entries: [localEntry(starter(true)[0])] })
  const { user, build, cancelBuild } = open(data, { text: 'Placed the shadow sketch.', tool: drawing })
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  expect(build).not.toHaveBeenCalled()
  const input = screen.getByLabelText('Ask the teacher')
  await user.type(input, 'Show me shadows{Enter}')
  await screen.findByRole('img', { name: /Moving shadow/ })
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  expect(cancelBuild).not.toHaveBeenCalled()
  const [card, options] = build.mock.calls[0]!
  expect(card.getAttribute('data-tile-kind')).toBe('activity')
  expect(card).toHaveTextContent('Where does the shadow end?')
  expect(options?.stage?.classList.contains('desk-stage')).toBe(true)
  expect(announced()).toHaveTextContent('New drawing: Where does the shadow end?')
  expect(announced()).toHaveAttribute('aria-live', 'polite')
  expect(input).toHaveFocus()
  // Both the original tile and the new tile stay open side by side.
  expect(document.querySelectorAll('.module-tile')).toHaveLength(2)

  // Working on the tile, switching pages, opening Notebook, or reopening the subject never replays the build.
  await user.type(screen.getByLabelText('Hour'), '{ArrowRight}')
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  expect(cancelBuild).toHaveBeenCalledTimes(1)
  expect(document.querySelector('.module-tile')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await screen.findByRole('img', { name: /Moving shadow/ })
  expect(build).toHaveBeenCalledTimes(1)

  await user.click(screen.getByRole('button', { name: 'Library' }))
  await screen.findByRole('heading', { name: 'Library' })
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await screen.findByRole('img', { name: /Moving shadow/ })
  expect(build).toHaveBeenCalledTimes(1)

  await user.click(screen.getByRole('button', { name: /Subjects/ }))
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  await screen.findByRole('img', { name: /Moving shadow/ })
  expect(build).toHaveBeenCalledTimes(1)
})

test('advancing a step in one tile never closes or alters a reference tile beside it', async () => {
  const twoStep = activity.parse({
    kind: 'steps',
    title: 'Laplace ODE',
    steps: [
      { ask: 'Step 1 prompt', why: 'Step 1 why' },
      { ask: 'Step 2 prompt', why: 'Step 2 why' },
    ],
  })
  const data = changeMain(newSubject('one', 'Diff Eq'), { entries: [localEntry(twoStep)] })
  const { user, build } = open(data, {
    text: 'Placed the Laplace transform formulas.',
    reference: {
      title: 'Laplace transform formulas',
      sections: [{ id: 's1', heading: 'Basics', body: '$\\mathcal{L}\\{1\\}=1/s$' }],
    },
  })
  await user.click(await screen.findByRole('button', { name: 'Diff Eq' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me Laplace formulas{Enter}')
  await screen.findByText('Laplace transform formulas')
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  expect(announced()).toHaveTextContent('New reference: Laplace transform formulas')

  // Advance from step 1 to step 2 in the problem tile: the formula tile stays open and untouched!
  await user.click(screen.getByRole('button', { name: 'Show step' }))
  await user.click(screen.getByRole('button', { name: /Next/ }))
  expect(screen.getByText('Step 2 prompt')).toBeVisible()
  expect(screen.getByText('Laplace transform formulas')).toBeVisible()
  expect(document.querySelectorAll('.module-tile')).toHaveLength(2)

  // User explicitly closes the formula tile; its opening message never reappears on the teacher sprite at Home.
  await user.click(screen.getByRole('button', { name: 'Close Laplace transform formulas' }))
  expect(document.querySelectorAll('.module-tile')).toHaveLength(1)
  expect(document.querySelector('.teacher-notice-card')).toBeNull()
  expect(screen.queryByText('Placed the Laplace transform formulas.')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'History' }))
  expect(await screen.findByText('Laplace transform formulas')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Delete Laplace transform formulas' }))
  await user.click(screen.getByRole('button', { name: /Confirm delete/ }))
  expect(screen.queryByText('Laplace transform formulas')).toBeNull()
  expect(document.querySelector('.teacher-notice-card')).toBeNull()
})

test('a long opening message stays in the module chat and never shows on the teacher at Home', async () => {
  const data = changeMain(newSubject('one', 'Diff Eq'), { entries: [localEntry(starter(true)[0])] })
  const long = 'Keep these beside the problem. '.repeat(50).trim()
  const { user, build } = open(data, {
    text: long,
    reference: {
      title: 'Laplace transform formulas',
      sections: [{ id: 's1', heading: 'Basics', body: '$\\mathcal{L}\\{1\\}=1/s$' }],
    },
  })
  await user.click(await screen.findByRole('button', { name: 'Diff Eq' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me Laplace formulas{Enter}')
  await screen.findByText('Laplace transform formulas')
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  // No dismissible intro banner at the top of the card; long opening notes live cleanly in the module's chat.
  expect(document.querySelector('.module-intro-note')).toBeNull()
  expect(document.querySelector('.teacher-notice-card')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Chat about Laplace transform formulas' }))
  expect(screen.getByText(long.slice(0, 120), { exact: false })).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Close Laplace transform formulas' }))
  expect(document.querySelector('.teacher-notice-card')).toBeNull()
  expect(screen.queryByText(long, { exact: false })).toBeNull()
})

test('an in-module answer lands directly in the module chat instead of piling up dismissible card notes', async () => {
  const data = changeMain(newSubject('one', 'Diff Eq'), { entries: [localEntry(starter(true)[0])] })
  const { user, build, teach } = open(data, {
    text: 'Here are the formulas.',
    reference: {
      title: 'Laplace transform formulas',
      sections: [{ id: 's1', heading: 'Basics', body: 'L{1} = 1/s' }],
    },
  })
  await user.click(await screen.findByRole('button', { name: 'Diff Eq' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me Laplace formulas{Enter}')
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  act(() => build.mock.calls[0]![1]!.onFinish!())

  teach.mockImplementationOnce(async () => JSON.stringify({ text: 'Check the sign of a.' }))
  await user.click(screen.getByRole('button', { name: 'Chat about Laplace transform formulas' }))
  await user.type(screen.getByLabelText('Question about Laplace transform formulas'), 'Why minus?{Enter}')
  expect(await screen.findByText('Check the sign of a.')).toBeVisible()
  expect(document.querySelector('[data-note-id]')).toBeNull()
  expect(document.querySelector('.module-intro-note')).toBeNull()
  expect(document.querySelector('.teacher-presence')?.getAttribute('data-teacher-phase')).not.toBe('thinking')
})

test('two new modules in one reply both settle in without adding dismissible intro banners', async () => {
  const data = changeMain(newSubject('one', 'Science'), { entries: [localEntry(starter(true)[0])] })
  const { user, build, cancelBuild } = open(data, {
    text: 'Here is the table and a sketch.',
    reference: { title: 'Shadow table', sections: [{ id: 's1', heading: 'Lengths', body: 'Noon is shortest.' }] },
    tool: drawing,
  })
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Show me shadows{Enter}')
  await waitFor(() => expect(build).toHaveBeenCalledTimes(2))
  expect(cancelBuild).not.toHaveBeenCalled()
  expect(document.querySelector('.module-intro-note')).toBeNull()
  expect(document.querySelector('.teacher-notice-card')).toBeNull()
})

test('a note that lands with a new module stays put while the pull-in plays: no cancel, no retype', async () => {
  const data = changeMain(newSubject('one', 'Diff Eq'), { entries: [localEntry(starter(true)[0])] })
  const glide = vi.spyOn(motion, 'glideToTarget').mockReturnValue(() => {})
  const { user, build, cancelBuild, teach } = open(data, {
    text: 'Here are the formulas.',
    reference: { title: 'Laplace transform formulas', sections: [{ id: 's1', heading: 'Basics', body: 'L{1} = 1/s' }] },
  })
  await user.click(await screen.findByRole('button', { name: 'Diff Eq' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me Laplace formulas{Enter}')
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  act(() => build.mock.calls[0]![1]!.onFinish!())

  // An in-module question whose reply both anchors a note and adds a new module.
  teach.mockImplementationOnce(async () =>
    JSON.stringify({
      text: 'Compare with this table.',
      reference: { title: 'Inverse transforms', sections: [{ id: 's1', heading: 'Pairs', body: '1/s to 1' }] },
    }),
  )
  await user.click(screen.getByRole('button', { name: 'Chat about Laplace transform formulas' }))
  await user.type(screen.getByLabelText('Question about Laplace transform formulas'), 'And back?{Enter}')
  await waitFor(() => expect(build).toHaveBeenCalledTimes(2))
  expect(cancelBuild).not.toHaveBeenCalled()
  expect(await screen.findByText('Compare with this table.')).toBeVisible()
  // Settling the pull-in (a key, a click, or its end) never sets off a late glide that would retype the note.
  act(() => build.mock.calls[1]![1]!.onFinish!())
  expect(glide).not.toHaveBeenCalled()
})

test('the pull-in starts as soon as the reply lands, not after a profile note finishes saving', async () => {
  const data = changeMain(newSubject('one', 'Science'), { entries: [localEntry(starter(true)[0])] })
  let release: () => void = () => {}
  let loads = 0
  const { user, build } = open(
    data,
    {
      text: 'Placed the shadow sketch.',
      tool: drawing,
      profile: { add: [{ text: 'Likes drawings first', kind: 'said' }] },
    },
    {
      loadProfile: () => {
        loads += 1
        if (loads === 1) return Promise.resolve({ version: 1 as const, notes: [] })
        return new Promise((resolve) => {
          release = () => resolve({ version: 1 as const, notes: [] })
        })
      },
      saveProfile: async () => {},
    },
  )
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Show me shadows{Enter}')
  await screen.findByRole('img', { name: /Moving shadow/ })
  // The profile load is still pending, yet the new card is already being pulled in.
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  expect(loads).toBeGreaterThanOrEqual(2)
  act(() => release())
})

test('a plan applied with Undo builds nothing', async () => {
  const base = changeMain(newSubject('one', 'Science'), { entries: [localEntry(starter(true)[0])] })
  const data: Subject = {
    ...base,
    journey: {
      steps: [{ id: 's1', topic: 'Light', task: 'Start here', minutes: 10 }],
      next: 's1',
      reason: 'Starting point',
      accepted: 0,
      archived: [],
    },
  }
  const { user, build, saved } = open(data, {
    text: 'Let us adjust the path.',
    plan: {
      outcome: 'Understand shadows',
      reason: 'Focus on shadows',
      next: 2,
      steps: [
        { id: 's1', topic: 'Light', task: 'Start', minutes: 10 },
        { id: 's2', topic: 'Shadows', task: 'Next', minutes: 15 },
      ],
    },
    tool: drawing,
  })
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Update my plan{Enter}')
  await screen.findByRole('img', { name: /Moving shadow/ })
  expect(build).not.toHaveBeenCalled()
  await waitFor(() => expect(saved().journey?.steps).toHaveLength(2))
  // Path updated · Undo lives in History; the teacher bubble stays empty after the turn.
  const history = screen.queryByRole('button', { name: 'Chat log' })
  if (history) await user.click(history)
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saved().journey?.steps).toHaveLength(1))
  expect(build).not.toHaveBeenCalled()
})

test('a demonstration spawns as its own tile beside the problem', async () => {
  const problem = activity.parse({
    kind: 'steps',
    title: 'Solve by integrating factor',
    steps: [{ ask: 'What is the integrating factor?', why: 'Use e^(2t).' }],
  })
  const data = changeMain(newSubject('one', 'Diff Eq'), { entries: [localEntry(problem)] })
  const { user, build } = open(data, {
    text: 'Watch how the slope field behaves.',
    explanation: {
      version: 1,
      kind: 'demonstrate',
      label: 'Slope field view',
      tool: { kind: 'ode', title: 'Direction field', a: -2, b: 6, initial: 1 },
    },
  })
  await user.click(await screen.findByRole('button', { name: 'Diff Eq' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Show me visually{Enter}')
  await screen.findByRole('button', { name: 'Maximize Slope field view' })
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  const [card, options] = build.mock.calls[0]!
  expect(card.getAttribute('aria-label')).toBe('Slope field view')
  expect(options?.stage?.classList.contains('desk-stage')).toBe(true)
  expect(announced()).toHaveTextContent('New drawing: Slope field view')
})

test('a text-only reply builds nothing and announces nothing', async () => {
  const data = changeMain(newSubject('one', 'Science'), { entries: [localEntry(starter(true)[0])] })
  const { user, build, teach } = open(data, { text: 'Think about the tip.' })
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Why?{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  await screen.findByText('Think about the tip.')
  expect(build).not.toHaveBeenCalled()
  expect(announced()).toBeEmptyDOMElement()
})
