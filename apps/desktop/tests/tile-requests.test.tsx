import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import {
  addModule,
  changeMain,
  createActivityModule,
  createReferenceModule,
  localEntry,
  newSubject,
  starter,
} from '../src/app'
import { activity, type StudioPort, type StudyStore, type Subject } from '../src/contracts'
import { Shell } from '../src/ui/Shell'
import { Studio } from '../src/ui/Studio'

afterEach(() => vi.restoreAllMocks())

const twoStep = activity.parse({
  kind: 'steps',
  title: 'Solve by integrating factor',
  steps: [
    { ask: 'What is the integrating factor?', why: 'Use e^(2t).' },
    { ask: 'Multiply through.', why: 'Then integrate.' },
  ],
})
const sheet = {
  title: 'Formula sheet',
  sections: [{ id: 's1', heading: 'Basics', body: 'SECRET-BODY-TEXT' }],
}

function room(data: Subject, extra: Partial<StudioPort> = {}) {
  const user = userEvent.setup()
  const teach = vi.fn<StudioPort['teach']>(async () => JSON.stringify({ text: 'Okay.' }))
  const cancel = vi.fn(async () => {})
  const port: StudioPort = {
    list: async () => [data],
    load: async () => ({ data, revision: 1 }),
    save: async (s, r) => {
      data = s
      return r + 1
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (share) => share.focus,
    setup: async () => 'ready',
    teach,
    cancel,
    ...extra,
  }
  render(<Shell mode="local" studio={port} />)
  return { user, teach, cancel }
}

function withModules(...mods: Parameters<typeof addModule>[1][]) {
  let data = changeMain(newSubject('s', 'Calc'), { entries: [localEntry(starter(true)[0])] })
  for (const mod of mods) data = addModule(data, mod)
  return data
}

test('a tile question keeps its draft and cannot be sent while a reply is running', async () => {
  const data = withModules(createReferenceModule('ref', sheet, 1))
  const { user, teach } = room(data)
  teach.mockImplementation(() => new Promise(() => {}))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.click(screen.getByRole('button', { name: 'Chat about Formula sheet' }))
  const field = screen.getByLabelText('Question about Formula sheet')
  await user.type(field, 'What is this?')
  await user.type(screen.getByLabelText('Ask the teacher'), 'Hello{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  expect(field).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Send question' })).toBeDisabled()
  expect(field).toHaveValue('What is this?')
  expect(teach).toHaveBeenCalledOnce()
})

test('a tile question about an unshared module names it without sending its content', async () => {
  const gone = { ...createReferenceModule('ref', sheet, 1), library: true, sourceIds: ['missing'] }
  const { user, teach } = room(withModules(gone))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.click(screen.getByRole('button', { name: 'Chat about Formula sheet' }))
  await user.type(screen.getByLabelText('Question about Formula sheet'), 'Explain this{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  const focus = JSON.parse(teach.mock.calls[0]![0].focus!)
  expect(focus).toMatchObject({ moduleId: 'ref', title: 'Formula sheet' })
  expect(JSON.stringify(focus)).not.toContain('SECRET-BODY-TEXT')
})

test('a tile question about a shareable module sends its content', async () => {
  const { user, teach } = room(withModules(createReferenceModule('ref', sheet, 1)))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.click(screen.getByRole('button', { name: 'Chat about Formula sheet' }))
  await user.type(screen.getByLabelText('Question about Formula sheet'), 'Explain this{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  expect(teach.mock.calls[0]![0].focus).toContain('SECRET-BODY-TEXT')
})

test('an activity tile outside the sharing selection cannot send its step', async () => {
  const gone = { ...createActivityModule('act', twoStep, 1, [], 'agent', undefined, 0), library: true, sourceIds: ['missing'] }
  const { user, teach } = room(withModules(gone))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  const tile = await screen.findByRole('article', { name: 'Solve by integrating factor' })
  await user.type(within(tile).getByLabelText('Your reasoning'), '2{Enter}')
  expect(await screen.findByText(/outside the current sharing selection/)).toBeVisible()
  expect(within(tile).getByRole('button', { name: 'Send step' })).toBeDisabled()
  expect(teach).not.toHaveBeenCalled()
})

test('Stop reports a failed cancel instead of an unhandled rejection', async () => {
  const cancel = vi.fn(async () => {
    throw Error('no active turn')
  })
  const { user, teach } = room(withModules(), { cancel })
  teach.mockImplementation(() => new Promise(() => {}))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Hello{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Stop' }))
  expect(await screen.findByText(/Couldn’t confirm the stop/)).toBeVisible()
})

test('a tile ask bar returns focus to its button on Escape, and cards offer no snap control', async () => {
  const { user } = room(withModules(createReferenceModule('ref', sheet, 1)))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  const ask = screen.getByRole('button', { name: 'Chat about Formula sheet' })
  await user.click(ask)
  await user.keyboard('{Escape}')
  expect(screen.queryByLabelText('Question about Formula sheet')).toBeNull()
  expect(ask).toHaveFocus()
  // The desk lays itself out, so there is nothing to snap, drag or resize.
  expect(screen.queryByRole('button', { name: 'Snap Formula sheet' })).toBeNull()
  expect(document.querySelector('.tile-resize-handle')).toBeNull()
})

test('focusing a tile by keyboard makes it the focused module', async () => {
  const { user } = room(withModules(createReferenceModule('a', { ...sheet, title: 'First' }, 1), createReferenceModule('b', { ...sheet, title: 'Second' }, 2)))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  const first = screen.getByRole('article', { name: 'First' })
  await user.click(first)
  expect(first).toHaveClass('focused')
  act(() => screen.getByRole('button', { name: 'Chat about Second' }).focus())
  await waitFor(() => expect(screen.getByRole('article', { name: 'Second' })).toHaveClass('focused'))
})

test('a failed save while closing is reported and offers to close without saving', async () => {
  const user = userEvent.setup()
  let data = newSubject('s', 'Calc')
  let close!: () => void
  const finishClose = vi.fn(async () => {})
  const store = { watchClose: async (cb: () => void) => void (close = cb), finishClose } as unknown as StudyStore
  const port: StudioPort = {
    list: async () => [data],
    load: async () => ({ data, revision: 1 }),
    save: async () => {
      throw Error('stale')
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (share) => share.focus,
    setup: async () => 'ready',
    teach: vi.fn(),
    cancel: async () => {},
  }
  render(<Studio port={port} store={store} examples={null} />)
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.click(await screen.findByRole('button', { name: 'Start with practice' }))
  await waitFor(() => expect(close).toBeTypeOf('function'))
  act(() => close())
  const alert = await screen.findByText(/Couldn’t save before closing/)
  expect(finishClose).not.toHaveBeenCalled()
  await user.click(within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Close without saving' }))
  expect(finishClose).toHaveBeenCalledOnce()
  void data
})

test('something the teacher adds while a tile fills the desk is shown, not hidden behind it', async () => {
  const data = withModules(createActivityModule('act', twoStep, 1))
  const { user, teach } = room(data)
  teach.mockResolvedValue(JSON.stringify({ text: 'Here are the formulas.', reference: { title: 'Laplace pairs', sections: [{ body: 'L{1} = 1/s' }] } }))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.click(screen.getByRole('button', { name: 'Maximize Solve by integrating factor' }))
  expect(screen.getByRole('button', { name: 'Restore Solve by integrating factor' })).toBeInTheDocument()
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me the Laplace formulas{Enter}')
  await waitFor(() => expect(screen.getByText('L{1} = 1/s')).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: 'Restore Solve by integrating factor' })).not.toBeInTheDocument()
})

test('a closed tile the teacher changes from the chat comes back out from behind a full desk', async () => {
  const data = withModules(createActivityModule('act', twoStep, 1), createReferenceModule('ref', sheet, 2))
  const { user, teach } = room(data)
  teach.mockResolvedValue(JSON.stringify({ text: 'Added it.', updateModule: { moduleId: 'ref', appendSections: [{ body: 'ADDED-SECTION' }] } }))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.click(screen.getByRole('button', { name: 'Close Formula sheet' }))
  await user.click(screen.getByRole('button', { name: 'Maximize Solve by integrating factor' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Add the shift rule to my formula sheet{Enter}')
  await waitFor(() => expect(screen.getByText('ADDED-SECTION')).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: 'Restore Solve by integrating factor' })).not.toBeInTheDocument()
})

test('asking for a file already on the desk while another tile fills it brings the file into view', async () => {
  const data = withModules(createActivityModule('act', twoStep, 1))
  data.sources = [{ id: 'f', name: 'formula sheet.pdf', disk: { path: 'formula sheet.pdf', size: 35, stamp: 'a' } }]
  const { user, teach } = room(data)
  teach.mockResolvedValueOnce(JSON.stringify({ text: 'Opened formula sheet.pdf.', document: { file: 'formula sheet.pdf' } }))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me the formula sheet pdf{Enter}')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Maximize formula sheet.pdf' })).toBeInTheDocument())
  await user.click(screen.getByRole('button', { name: 'Maximize Solve by integrating factor' }))
  expect(screen.queryByRole('button', { name: 'Maximize formula sheet.pdf' })).not.toBeInTheDocument()
  teach.mockResolvedValueOnce(JSON.stringify({ text: 'Opened formula sheet.pdf.', document: { file: 'formula sheet.pdf' } }))
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me the formula sheet pdf again{Enter}')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Maximize formula sheet.pdf' })).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: 'Restore Solve by integrating factor' })).not.toBeInTheDocument()
})

test('a reply that adds a tile while the conversation view is open brings the desk back', async () => {
  const data = withModules(createActivityModule('act', twoStep, 1))
  const { user, teach } = room(data)
  teach.mockResolvedValue(JSON.stringify({ text: 'Here.', reference: { title: 'Laplace pairs', sections: [{ body: 'PAIR-BODY' }] } }))
  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  await user.click(screen.getByRole('button', { name: 'Hide workbench' }))
  expect(screen.queryByRole('button', { name: 'Maximize Solve by integrating factor' })).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('Ask the teacher'), 'Give me the Laplace pairs{Enter}')
  await waitFor(() => expect(screen.getByText('PAIR-BODY')).toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'Maximize Laplace pairs' })).toBeInTheDocument()
})

test('a module chat streams quick answers beside a running main reply, never prefills the box, and keeps Escape local', async () => {
  const data = withModules(createReferenceModule('ref', sheet, 1))
  let finishChat!: (value: string) => void
  const chat = vi.fn<NonNullable<StudioPort['chat']>>(
    (_share, _approved, onText) =>
      new Promise<string>((resolve) => {
        onText?.('It comes from ')
        finishChat = resolve
      }),
  )
  const previewChat = vi.fn<NonNullable<StudioPort['previewChat']>>(async (s) => s.focus ?? '')
  const { user, teach, cancel } = room(data, { chat, previewChat, cancelChat: vi.fn(async () => {}) })
  teach.mockImplementation(() => new Promise(() => {}))

  await user.click(await screen.findByRole('button', { name: 'Calc' }))
  // Start a long main lesson turn.
  await user.type(screen.getByLabelText('Ask the teacher'), 'Build a big lesson{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())

  // Open chat from a section's Ask button: the input stays empty and the part is shown as a removable chip.
  const tile = screen.getByRole('article', { name: 'Formula sheet' })
  await user.click(within(tile).getByRole('button', { name: /Ask about/i }))
  const field = screen.getByLabelText('Question about Formula sheet')
  expect(field).toHaveValue('')
  expect(within(tile).getByText(/About/)).toBeVisible()
  expect(within(tile).getByRole('button', { name: /Change the module instead/i })).toBeDisabled()

  // Pressing Escape inside the module chat closes it without cancelling the running main reply.
  await user.keyboard('{Escape}')
  expect(screen.queryByLabelText('Question about Formula sheet')).toBeNull()
  expect(cancel).not.toHaveBeenCalled()

  // Reopen and send a quick question while the main turn is still running.
  await user.click(screen.getByRole('button', { name: 'Chat about Formula sheet' }))
  const input = screen.getByLabelText('Question about Formula sheet')
  await user.type(input, 'Why does it work?{Enter}')
  await waitFor(() => expect(chat).toHaveBeenCalledOnce())
  // Only what the learner typed is sent as `check`; module content rides in `focus`.
  expect(chat.mock.calls[0]![0].check).toBe('Why does it work?')
  expect(chat.mock.calls[0]![0].focus).toContain('SECRET-BODY-TEXT')
  expect(screen.getByText('It comes from')).toBeVisible()

  act(() => finishChat('It comes from integration by parts.'))
  await waitFor(() => expect(screen.getByText('It comes from integration by parts.')).toBeVisible())
  // Count badge shows both learner + teacher messages.
  expect(screen.getByRole('button', { name: 'Close chat about Formula sheet' })).toHaveTextContent('2')
})
