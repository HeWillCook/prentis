import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { harnessInstall, laneModels, logAttempt, newSubject } from '../app'
import { subject, type Harness, type Share, type StudioPort, type Subject } from '../contracts'
import { StudyRoom } from './StudyRoom'

function openRoom(data: Subject, reply?: (share: Share) => string | Promise<string>, harness: Harness = 'antigravity') {
  const save = vi.fn(async (data: Subject, revision: number) => {
    expect(subject.safeParse(data).success).toBe(true)
    return revision + 1
  })
  const lesson = vi.fn(async () => { throw Error('Unexpected lesson turn') })
  const chat = vi.fn(async (share: Share) => reply?.(share) ?? '')
  const port: StudioPort = {
    list: async () => [], load: async () => ({ data, revision: 1 }), save,
    findMaterials: async () => [], readMaterial: async () => [], setup: async () => 'ready',
    preview: lesson, teach: lesson, cancel: async () => {},
    ...(reply ? { previewChat: async () => 'approved', chat } : {}),
  }
  const choice = { harness, models: {} }
  const lanes = laneModels(choice)
  const view = render(<StudyRoom port={port} saves={new Map()} working={vi.fn()} visible notify={vi.fn()}
    initial={{ data, revision: 1 }} model={lanes.lesson} install={harnessInstall(harness, 'local')}
    teacher={{ choice, lanes, connected: [harness], switchTo: vi.fn() }} setup={vi.fn()} home={vi.fn()} />)
  return { ...view, chat, save, lesson }
}

const base = newSubject('technical', 'Sample interviews', 'Practice for a coding interview')
const enabled = { ...base, packs: ['interview' as const] }

test('the scoped teacher proposal waits for a saved pack choice', async () => {
  const user = userEvent.setup()
  const { chat, lesson, save } = openRoom(base, () => 'interview')
  expect(screen.queryByRole('button', { name: 'Interview' })).not.toBeInTheDocument()
  const composer = screen.getByRole('combobox', { name: 'Ask the teacher' })
  await user.type(composer, '/settings{Enter}')
  const settings = within(await screen.findByRole('dialog', { name: 'Subject settings' }))
  await user.click(settings.getByRole('button', { name: 'Ask teacher about the Interview pack' }))
  await user.click(await settings.findByRole('button', { name: 'Select Interview' }))
  expect(save.mock.calls.some(([snapshot]) => snapshot.packs?.includes('interview'))).toBe(false)
  await user.click(settings.getByRole('button', { name: 'Save packs' }))
  await user.click(settings.getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: 'Interview' }))
  expect(await screen.findByRole('dialog', { name: 'Interview' })).toBeVisible()
  expect(chat.mock.calls[0]?.[0]).toMatchObject({ interview: 'proposal', refs: [], previous: false })
  expect(lesson).not.toHaveBeenCalled()
})

test('Today serves a LeetCode retry in Review and an unaided solve clears it without a teacher', async () => {
  const user = userEvent.setup()
  const data = logAttempt(enabled, { id: 'old', title: 'Synthetic queue', url: 'https://leetcode.com/problems/sample-queue/',
    help: 'hinted', solved: true, minutes: 11, bug: 'Boundary case', retry: 'Try a one-element input' },
  { now: 1000, day: '2001-01-01' })!
  const { save, chat, lesson } = openRoom({ ...data, calibrating: false })
  await user.click(await screen.findByRole('button', { name: /Review 1 item/ }))
  expect(await screen.findByText('Try a one-element input')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Open retry' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'Interview' }))
  expect(dialog.getByRole('textbox', { name: 'Problem title' })).toHaveValue('Synthetic queue')
  await user.type(dialog.getByRole('spinbutton', { name: 'Minutes taken' }), '7')
  await user.click(dialog.getByRole('checkbox', { name: 'Solved' }))
  await user.click(dialog.getByRole('button', { name: 'Save attempt' }))
  expect(await dialog.findByText('Attempt saved.')).toBeVisible()
  await waitFor(() => expect(save.mock.calls.at(-1)?.[0].interview?.attempts).toHaveLength(2))
  expect(chat).not.toHaveBeenCalled()
  expect(lesson).not.toHaveBeenCalled()
})

test('an interview is a saved conversation the learner starts, steers, ends and reopens', async () => {
  const user = userEvent.setup()
  const heard: Record<string, unknown>[] = []
  const { chat, save, lesson } = openRoom(enabled, ({ focus }) => {
    const work = JSON.parse(focus)
    heard.push(work)
    if (work.event === 'open') return 'Hey, I’m glad you made it. What did you build last?'
    if (work.event === 'debrief') return 'You explained the tradeoff well, but skipped empty input.'
    return /hint/.test(work.messages.at(-1).text) ? '[help]Remember what you’ve seen.' : 'No, it isn’t sorted. Why does that matter to you?'
  }, 'claude')
  const launch = screen.getByRole('button', { name: 'Interview' })
  await user.click(launch)
  const pack = () => within(screen.getByRole('dialog', { name: 'Interview' }))
  const brief = await screen.findByRole('textbox', { name: /What are you practicing for/ })
  expect(brief).toHaveFocus()
  await user.type(brief, 'Backend role, be tough')
  expect(chat).not.toHaveBeenCalled()
  await user.click(pack().getByRole('button', { name: 'Start' }))
  // The interviewer speaks first, and its words arrive untouched.
  expect(await pack().findByText('Hey, I’m glad you made it. What did you build last?')).toBeVisible()

  await user.type(pack().getByRole('textbox', { name: 'Scratchpad' }), 'return 0')
  const answer = pack().getByRole('textbox', { name: 'Your answer' })
  await user.type(answer, 'Is it sorted?{Enter}')
  expect(await pack().findByText('No, it isn’t sorted. Why does that matter to you?')).toBeVisible()
  expect(answer).toHaveValue('')
  expect(heard[1]).toMatchObject({ event: 'reply', brief: 'Backend role, be tough', scratchpad: 'return 0' })
  expect(pack().queryByText('With help')).not.toBeInTheDocument()

  // A quick ask leaves the half-typed answer alone and records the help.
  await user.type(answer, 'Because I could')
  await user.click(pack().getByRole('button', { name: 'Give me a hint' }))
  expect(await pack().findByText('Remember what you’ve seen.')).toBeVisible()
  expect(pack().getByText('With help')).toBeVisible()
  expect(answer).toHaveValue('Because I could')

  // Closing keeps everything, including the unsent answer.
  await user.keyboard('{Escape}')
  expect(launch).toHaveFocus()
  await user.click(launch)
  await user.click(await screen.findByRole('button', { name: 'Backend role, be tough' }))
  expect(pack().getByRole('textbox', { name: 'Scratchpad' })).toHaveValue('return 0')
  expect(pack().getByRole('textbox', { name: 'Your answer' })).toHaveValue('Because I could')
  expect(chat).toHaveBeenCalledTimes(3)

  await user.click(pack().getByRole('button', { name: 'End and get feedback' }))
  expect(await pack().findByText('You explained the tradeoff well, but skipped empty input.')).toBeVisible()
  expect(pack().getByText('Interview ended')).toBeVisible()
  expect(heard.map(({ event }) => event)).toEqual(['open', 'reply', 'reply', 'debrief'])
  // Main practice runs on the lesson model of the learner's own teacher.
  expect(chat.mock.calls[0]![0]).toMatchObject({
    install: 'claude', interview: 'mock', refs: [], model: laneModels({ harness: 'claude', models: {} }).lesson,
  })
  await waitFor(() => expect(save.mock.calls.at(-1)?.[0].interview?.sessions?.[0]?.messages).toHaveLength(6))
  expect(save.mock.calls.at(-1)?.[0].evidence).toEqual(base.evidence)
  expect(lesson).not.toHaveBeenCalled()
})

test('a failed reply keeps the message and can be asked for again', async () => {
  const user = userEvent.setup()
  let turns = 0
  openRoom(enabled, () => {
    if (++turns === 2) throw 'The teacher didn’t answer.'
    return turns === 1 ? 'Hi. Ready?' : 'Good. Tell me more.'
  })
  await user.click(screen.getByRole('button', { name: 'Interview' }))
  await user.click(await screen.findByRole('button', { name: 'Start' }))
  await screen.findByText('Hi. Ready?')
  await user.type(screen.getByRole('textbox', { name: 'Your answer' }), 'Ready{Enter}')
  expect(await screen.findByRole('alert')).toHaveTextContent('The teacher didn’t answer.')
  expect(screen.getByText('Ready')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Get a reply' }))
  expect(await screen.findByText('Good. Tell me more.')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('ending while a reply is on its way stops it and still gets feedback', async () => {
  const user = userEvent.setup()
  let release = (_: string) => {}
  const { chat } = openRoom(enabled, ({ focus }) => {
    const { event } = JSON.parse(focus)
    if (event === 'open') return 'Hi. Ready?'
    return event === 'reply' ? new Promise<string>((done) => { release = done }) : 'Short, but clear.'
  })
  await user.click(screen.getByRole('button', { name: 'Interview' }))
  await user.click(await screen.findByRole('button', { name: 'Start' }))
  await screen.findByText('Hi. Ready?')
  await user.type(screen.getByRole('textbox', { name: 'Your answer' }), 'Ready{Enter}')
  await waitFor(() => expect(chat).toHaveBeenCalledTimes(2))
  await user.click(screen.getByRole('button', { name: 'End and get feedback' }))
  release('A late reply')
  expect(await screen.findByText('Short, but clear.')).toBeVisible()
  expect(screen.queryByText('A late reply')).not.toBeInTheDocument()
})

test('/interview takes what you want in your own words and still waits for Start', async () => {
  const user = userEvent.setup()
  const { chat } = openRoom(enabled, () => 'Hi.')
  await user.type(screen.getByRole('combobox', { name: 'Ask the teacher' }), '/interview system design, go easy{Enter}')
  expect(await screen.findByRole('textbox', { name: /What are you practicing for/ })).toHaveValue('system design, go easy')
  expect(chat).not.toHaveBeenCalled()
})
