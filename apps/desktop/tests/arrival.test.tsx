import { render, screen, waitFor } from '@testing-library/react'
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

function open(data: Subject, reply: object) {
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
  }
  render(<Shell mode="local" studio={port} />)
  return { user, build, cancelBuild, teach }
}

const announced = () => document.querySelector('.arrival-announce')!

test('the teacher builds a new board once, announces its title and leaves focus in the composer', async () => {
  const data = changeMain(newSubject('one', 'Science'), { entries: [localEntry(starter(true)[0])] })
  const { user, build, cancelBuild } = open(data, { text: 'Move the tip.', tool: drawing })
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  expect(build).not.toHaveBeenCalled()
  const input = screen.getByLabelText('Ask the teacher')
  await user.type(input, 'Show me shadows{Enter}')
  await screen.findByRole('img', { name: /Moving shadow/ })
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  // Switching to the arriving board must not cancel its own choreography.
  expect(cancelBuild).not.toHaveBeenCalled()
  const [card, options] = build.mock.calls[0]!
  expect(card).toBe(document.querySelector('[data-spatial-card="problem"]'))
  expect(card).toHaveTextContent('Where does the shadow end?')
  expect(options?.home?.classList.contains('teacher-sprite')).toBe(true)
  expect(announced()).toHaveTextContent('New drawing: Where does the shadow end?')
  expect(announced()).toHaveAttribute('aria-live', 'polite')
  expect(input).toHaveFocus()

  // Working on the board, switching pages (unmounting the board), opening the
  // Notebook, or reopening the subject never replays the build.
  await user.type(screen.getByLabelText('Hour'), '{ArrowRight}')
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  expect(cancelBuild).toHaveBeenCalledTimes(1)
  expect(document.querySelector('[data-spatial-card="problem"]')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  await screen.findByRole('img', { name: /Moving shadow/ })
  expect(build).toHaveBeenCalledTimes(1)

  await user.click(screen.getByRole('button', { name: /Notebook/ }))
  await user.click(await screen.findByRole('button', { name: 'Close' }))
  await screen.findByRole('img', { name: /Moving shadow/ })
  expect(build).toHaveBeenCalledTimes(1)

  await user.click(screen.getByRole('button', { name: /Subjects/ }))
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  await screen.findByRole('img', { name: /Moving shadow/ })
  expect(build).toHaveBeenCalledTimes(1)
})

test('a reply that kept the learner’s place builds when that board first opens', async () => {
  const data = changeMain(newSubject('one', 'Science'), { entries: [localEntry(starter(true)[0])] })
  let finish!: (raw: string) => void
  const user = userEvent.setup()
  const build = vi.spyOn(motion, 'assemble').mockReturnValue(() => {})
  let saved = data
  const port: StudioPort = {
    list: async () => [saved],
    load: async () => ({ data: saved, revision: 1 }),
    save: async (s, r) => {
      saved = subject.parse(s)
      return r + 1
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (s) => s.focus,
    teach: () => new Promise<string>((resolve) => { finish = resolve }),
    setup: async () => 'ready',
    cancel: async () => {},
  }
  render(<Shell mode="local" studio={port} />)
  await user.click(await screen.findByRole('button', { name: 'Science' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Show me shadows{Enter}')
  await waitFor(() => expect(finish).toBeDefined())

  // The learner interacts with their current board before the reply lands.
  const workInput = document.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-spatial-card="problem"] input, [data-spatial-card="problem"] textarea')!
  await user.type(workInput, '42')
  finish(JSON.stringify({ text: 'Here is a shadow sketch.', tool: drawing }))

  // The new board is offered in the teacher bubble, not forced over the learner's work.
  const openBoard = await screen.findByRole('button', { name: /Where does the shadow end\?/ })
  expect(build).not.toHaveBeenCalled()

  // Opening it plays the build once.
  await user.click(openBoard)
  await screen.findByRole('img', { name: /Moving shadow/ })
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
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
  const { user, build } = open(data, {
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
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(build).not.toHaveBeenCalled()
})

test('a demonstration is built on the side card, not the problem', async () => {
  const problem = activity.parse({
    kind: 'steps',
    title: 'Solve by integrating factor',
    steps: [{ ask: 'What is the integrating factor?', why: 'Use e^(2t).' }],
  })
  const data = changeMain(newSubject('one', 'Diff Eq'), { entries: [localEntry(problem)] })
  const { user, build } = open(data, {
    text: 'Watch how the slope field behaves.',
    explanation: { version: 1, kind: 'demonstrate', label: 'Slope field view', tool: { kind: 'ode', title: 'Direction field', a: -2, b: 6, initial: 1 } },
  })
  await user.click(await screen.findByRole('button', { name: 'Diff Eq' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Show me visually{Enter}')
  await screen.findByRole('button', { name: 'Expand' })
  await waitFor(() => expect(build).toHaveBeenCalledTimes(1))
  const [card, options] = build.mock.calls[0]!
  expect(card).toBe(document.querySelector('[data-spatial-card="response"]'))
  expect(options?.content).toBe(card.querySelector('.spatial-card-body'))
  expect(announced()).toHaveTextContent('New example: Slope field view')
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
