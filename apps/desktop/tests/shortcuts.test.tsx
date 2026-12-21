import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { Shell } from '../src/ui/Shell'
import {
  addModule,
  beatSummary,
  createActivityModule,
  createReferenceModule,
  ensureWorkspace,
  mainThread,
  newSubject,
  openSaved,
  saveModule,
} from '../src/app'
import { activity, subject, type StudioPort, type Subject } from '../src/contracts'

const beat = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Logistic growth',
  archetype: 'intuition',
  stages: [
    {
      id: 'one',
      label: 'Predict',
      blocks: [
        {
          kind: 'predict',
          id: 'p1',
          prompt: 'What happens near the carrying capacity?',
          choices: ['Growth slows', 'Growth speeds up'],
          answer: 'Growth slows',
          why: 'The factor shrinks toward zero.',
        },
      ],
    },
  ],
})
const journey = {
  steps: [
    { id: 'logistic', topic: 'Logistic growth', task: 'Predict', minutes: 5 },
    { id: 'next-topic', topic: 'Harvesting', task: 'Practice', minutes: 5 },
  ],
  next: 'logistic',
  reason: 'Start here.',
  accepted: 1,
  archived: [],
}

function desk(): Subject {
  const data = newSubject('calc', 'Calculus')
  return addModule(
    data,
    createReferenceModule('sheet', { title: 'Trig identities', sections: [{ body: 'sin^2 x + cos^2 x = 1' }] }, 1),
  )
}

function enter(initial: Subject, reply: StudioPort['teach'] = async () => JSON.stringify({ text: 'Here is how.' })) {
  const user = userEvent.setup()
  let saved = initial
  const teach = vi.fn<StudioPort['teach']>(reply)
  const cancel = vi.fn(async () => {})
  const preview = vi.fn<StudioPort['preview']>(async (share) => share.focus)
  const port: StudioPort = {
    findMaterials: async () => [],
    readMaterial: async () => [],
    list: async () => [saved],
    load: async () => ({ data: saved, revision: 3 }),
    save: async (s, r) => {
      saved = subject.parse(s)
      return r + 1
    },
    setup: async () => 'ready',
    preview,
    teach,
    cancel,
  }
  render(<Shell mode="local" studio={port} />)
  return { user, teach, preview, cancel, saved: () => saved }
}

test('⌘S names and saves a card, and ⌘O reopens it as a fresh copy without asking the teacher', async () => {
  const { user, teach, preview, saved } = enter(desk())
  await user.click(await screen.findByRole('button', { name: 'Calculus' }))
  await screen.findByRole('button', { name: 'Close Trig identities' })

  await user.keyboard('{Meta>}s{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Save to Library' })
  const name = within(dialog).getByLabelText('Name')
  expect(name).toHaveValue('Trig identities · reference sheet')
  await user.clear(name)
  await user.type(name, 'My trig sheet{Enter}')
  await waitFor(() => expect(saved().saved?.map((i) => i.name)).toEqual(['My trig sheet']))
  // The confirmation shows in the room, not only on the subject list.
  expect(await screen.findByText('Saved “My trig sheet”. Find it with ⌘O.')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Close Trig identities' }))
  await user.keyboard('{Meta>}o{/Meta}')
  const open = await screen.findByRole('dialog', { name: 'Open' })
  await user.type(within(open).getByRole('combobox'), 'trig')
  expect(within(open).getByRole('option', { name: /My trig sheet/ })).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('button', { name: 'Close My trig sheet' })).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()
})

test('slash commands run locally, and an unknown one is never sent', async () => {
  const { user, teach } = enter(desk())
  await user.click(await screen.findByRole('button', { name: 'Calculus' }))
  const box = await screen.findByLabelText('Ask the teacher')

  await user.type(box, '/hlep{Enter}')
  expect(await screen.findByText(/No command “\/hlep”/)).toBeVisible()
  expect(box).toHaveValue('/hlep')

  await user.clear(box)
  await user.type(box, '/next{Enter}')
  expect(await screen.findByText('Finish the Beat on your desk first.')).toBeVisible()

  await user.clear(box)
  await user.type(box, '/library')
  expect(screen.getByRole('option', { name: /Open the Library/ })).toBeVisible()
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible()
  expect(box).toHaveValue('')
  expect(teach).not.toHaveBeenCalled()
})

test('an @mention opens the saved card and points the next question at it', async () => {
  const { user, teach } = enter(desk())
  await user.click(await screen.findByRole('button', { name: 'Calculus' }))
  // Save the sheet first, then close it so @mention brings it back cleanly.
  await user.keyboard('{Meta>}s{/Meta}')
  await user.click(await screen.findByRole('button', { name: /^Save$/ }))
  await user.click(await screen.findByRole('button', { name: 'Close Trig identities' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, 'Why does @tri')
  expect(screen.getByRole('option', { name: /Trig identities/ })).toBeVisible()
  await user.keyboard('{Enter}')
  await user.type(box, 'hold?{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  const share = teach.mock.calls[0]![0]
  expect(share.focus).toContain('"title":"Trig identities')
  expect(await screen.findByRole('button', { name: /Close Trig identities/ })).toBeVisible()
})

test('after a mention, Enter sends the message instead of picking the name again', async () => {
  const { user, teach } = enter(desk())
  await user.click(await screen.findByRole('button', { name: 'Calculus' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '@tri')
  await user.keyboard('{Enter}')
  await user.type(box, 'in{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  expect(teach.mock.calls[0]![0].focus).toContain('"moduleId":"sheet"')
})

test('/next sends the same request as the Next beat button and leaves the box empty', async () => {
  let data = addModule({ ...newSubject('bio', 'Biology'), journey }, createActivityModule('beat1', beat, 1, [], 'agent', 'logistic'))
  const done = { stage: 0, predictions: { '0:0': 'Growth slows' }, completed: { '0:0': 'clean' as const } }
  data = {
    ...data,
    workspace: {
      ...data.workspace!,
      modules: data.workspace!.modules.map((m) => (m.kind === 'activity' ? { ...m, work: { ...m.work, beat: done } } : m)),
    },
  }
  const { user, teach, saved } = enter(data)
  await user.click(await screen.findByRole('button', { name: 'Biology' }))
  expect(await screen.findByRole('button', { name: /Next beat/ })).toBeVisible()
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/next')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  const summary = beatSummary(beat.kind === 'beat' ? beat : (undefined as never), done)
  await waitFor(() => expect(mainThread(saved()).entries.at(-1)!.question).toBe(summary + ' Give me the next adaptive Beat.'))
  expect(box).toHaveValue('')
  expect(mainThread(saved()).nextDraft).toBeUndefined()
})

test('a command typed during a reply runs locally and never steers or stops it', async () => {
  const { user, teach, cancel } = enter(desk(), () => new Promise<string>(() => {}))
  await user.click(await screen.findByRole('button', { name: 'Calculus' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, 'Why?{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  await user.type(box, '/open trig{Enter}')
  expect(await screen.findByRole('button', { name: 'Close Trig identities' })).toBeVisible()
  await user.keyboard('{Meta>}o{/Meta}')
  await screen.findByRole('dialog', { name: 'Open' })
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Open' })).toBeNull())
  await user.type(box, '/')
  expect(screen.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox', { name: 'Commands' })).toBeNull()
  // The teacher's bubble shows progress during a reply, so the result shows under the message box.
  await user.clear(box)
  await user.type(box, '/save Trig sheet{Enter}')
  expect(await screen.findByText('Saved “Trig sheet”. Find it with ⌘O.')).toBeVisible()
  await user.type(box, 'a')
  expect(screen.queryByText('Saved “Trig sheet”. Find it with ⌘O.')).toBeNull()
  expect(cancel).not.toHaveBeenCalled()
  expect(teach).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Stop' })).toBeVisible()
})

test('finishing a reopened saved Beat is practice: the path does not move', async () => {
  let data = addModule({ ...newSubject('bio', 'Biology'), journey }, createActivityModule('beat1', beat, 1, [], 'agent', 'logistic'))
  data = saveModule(data, 'beat1', 2).data
  data = { ...data, workspace: { ...data.workspace!, modules: data.workspace!.modules.map((m) => ({ ...m, open: false })) } }
  data = openSaved(data, data.saved![0]!.id, 3)!.data
  expect(ensureWorkspace(data).modules.filter((m) => m.open)).toHaveLength(1)
  const { user, saved } = enter(data)
  await user.click(await screen.findByRole('button', { name: 'Biology' }))
  await user.click(await screen.findByRole('button', { name: 'Growth slows' }))
  await waitFor(() =>
    expect(ensureWorkspace(saved()).modules.find((m) => m.savedId)!.kind === 'activity' &&
      JSON.stringify(ensureWorkspace(saved()).modules.find((m) => m.savedId))).toContain('Growth slows'),
  )
  expect(saved().journey!.next).toBe('logistic')
  expect(saved().evidence ?? []).toEqual([])
})

test('/notes opens the Library on Notes without sending a message, and /write is gone', async () => {
  const { user, teach, preview } = enter(desk())
  await user.click(await screen.findByRole('button', {name:'Calculus'}))
  await user.type(await screen.findByLabelText('Ask the teacher'), '/notes{Enter}')
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Notes' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('region', { name: 'Notes' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Writing' })).toBeNull()
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()
})

test.each(['/write', '/draft', '/clips', '/notebook'])('the old command %s is no longer a command and is never sent', async (command) => {
  const { user, teach } = enter(desk())
  await user.click(await screen.findByRole('button', {name:'Calculus'}))
  await user.type(await screen.findByLabelText('Ask the teacher'), command + '{Enter}')
  expect(await screen.findByText(new RegExp(`No command “${command}”`))).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
})

// /export once exported a Writing draft; it now exports the whole subject as Markdown and
// still never reaches the teacher.
test('/export opens the subject export locally and is never sent', async () => {
  const { user, teach } = enter(desk())
  await user.click(await screen.findByRole('button', {name:'Calculus'}))
  await user.type(await screen.findByLabelText('Ask the teacher'), '/export{Enter}')
  const dialog = await screen.findByRole('dialog', {name:'Export as Markdown'})
  expect(await within(dialog).findByRole('button', {name:'Choose a folder and export'})).toBeVisible()
  expect(screen.getAllByRole('button', {name:'Choose a folder and export'})).toHaveLength(1)
  expect(teach).not.toHaveBeenCalled()
})

test('Library reopens this subject’s notes without disturbing the chat draft, and an old essay draft stays saved but hidden', async () => {
  const { user, teach, saved } = enter({...desk(), writing: {
    stage:'draft', title:'A short essay', body:'The sample varied.', outline:'', checked:[], updatedAt:1,
  }, clips:[{id:'clip', sourceId:'source', text:'A saved line', kind:'quote', page:1, createdAt:1}]})
  await user.click(await screen.findByRole('button', {name:'Calculus'}))
  await user.type(await screen.findByLabelText('Ask the teacher'), 'A separate draft')
  await user.click(screen.getByRole('button', {name:'Library'}))
  await user.click(await screen.findByRole('button', {name:'Notes'}))
  expect(await screen.findByText(/A saved line/)).toBeVisible()
  expect(screen.queryByText('The sample varied.')).toBeNull()
  await user.click(screen.getByRole('button', {name:'Learn'}))
  expect(await screen.findByLabelText('Ask the teacher')).toHaveValue('A separate draft')
  expect(teach).not.toHaveBeenCalled()
  expect(saved().writing?.body).toBe('The sample varied.')
})

test('a lesson message hands the shared notes to the teacher preview, minus a kept-back one', async () => {
  const start = {
    ...desk(),
    sources: [{ id: 'src', name: 'Notes.md', count: 2, gaps: 0 }],
    clips: [
      { id: 'a', sourceId: 'src', text: 'SHARED_LINE', kind: 'highlight' as const, page: 1, createdAt: 1, note: 'my reading of it' },
      { id: 'b', sourceId: 'src', text: 'KEPT_LINE', kind: 'highlight' as const, page: 2, createdAt: 2, private: true as const },
    ],
  }
  const { user, preview } = enter(start)
  await user.click(await screen.findByRole('button', {name:'Calculus'}))
  await user.type(await screen.findByLabelText('Ask the teacher'), 'Is my note right?{Enter}')
  await waitFor(() => expect(preview).toHaveBeenCalled())
  const share = preview.mock.calls[0]![0]
  expect(share.learnerNotes?.highlights).toEqual([{ source: 'Notes.md', page: 1, passage: 'SHARED_LINE', note: 'my reading of it' }])
  expect(JSON.stringify(share)).not.toContain('KEPT_LINE')
  expect(share.brief ?? '').not.toContain('SHARED_LINE')
})
