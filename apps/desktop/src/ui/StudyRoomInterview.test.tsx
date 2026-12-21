import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { harnessInstall, laneModels, logAttempt, newSubject } from '../app'
import { subject, type Harness, type Share, type StudioPort, type Subject } from '../contracts'
import { StudyRoom } from './StudyRoom'

function openRoom(data: Subject, reply?: (share: Share) => string, harness: Harness = 'antigravity') {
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

const base = newSubject('technical', 'Sample interviews', 'Practice a timed coding interview')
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
  expect(await screen.findByRole('dialog', { name: 'Interview pack' })).toBeVisible()
  expect(chat.mock.calls[0]?.[0]).toMatchObject({ interview: 'proposal', refs: [], previous: false })
  expect(lesson).not.toHaveBeenCalled()
})

test('mock buffers interviewer replies, resumes its code and stores a cited score without progress', async () => {
  const user = userEvent.setup()
  let codeReplies = 0
  const { chat, save, lesson } = openRoom(enabled, ({ interview }) => {
    if (interview === 'score') return 'yes "return 0"\nno ""\nno ""\nno ""'
    return [
      'You can start with a hash map.',
      'def example(values): return 0',
      'The input has 0 to 100,000 packages.',
    ][codeReplies++] ?? 'What would you test first?'
  })
  const launch = screen.getByRole('button', { name: 'Interview' })
  await user.click(launch)
  let dialog = within(await screen.findByRole('dialog', { name: 'Interview pack' }))
  await user.click(dialog.getByRole('button', { name: 'Start round' }))
  await user.click(dialog.getByRole('button', { name: 'Finish section' }))
  await user.type(dialog.getByRole('textbox', { name: 'Code' }), 'return 0')
  expect(chat).not.toHaveBeenCalled()
  await user.click(dialog.getByRole('button', { name: 'Ask for a follow-up' }))
  expect(await dialog.findByText(/Reply held back/)).toHaveTextContent('Talk me through your reasoning')
  expect(dialog.queryByText(/hash map/)).not.toBeInTheDocument()
  await user.click(dialog.getByRole('button', { name: 'Ask for a follow-up' }))
  await waitFor(() => expect(chat.mock.calls).toHaveLength(2))
  expect(dialog.queryByText(/def example/)).not.toBeInTheDocument()
  expect(dialog.queryByText(/With help/)).not.toBeInTheDocument()
  await user.type(dialog.getByRole('textbox', { name: 'Ask the interviewer' }), 'How big?{Enter}')
  expect(await dialog.findByText(/input has 0 to 100,000 packages/, { selector: 'p' })).toBeVisible()
  await user.keyboard('{Escape}')
  expect(launch).toHaveFocus()
  await user.click(launch)
  dialog = within(await screen.findByRole('dialog', { name: 'Interview pack' }))
  await user.click(dialog.getByRole('button', { name: 'Resume round' }))
  expect(dialog.getByRole('textbox', { name: 'Code' })).toHaveValue('return 0')
  for (let i = 0; i < 3; i++) await user.click(dialog.getByRole('button', { name: 'Finish section' }))
  await user.click(dialog.getByRole('button', { name: 'Ask teacher to score' }))
  expect(await dialog.findByText('Runnable unaided code · Yes')).toBeVisible()
  expect(dialog.getByText(/Next retry: Trace one normal input/)).toBeVisible()
  await waitFor(() => expect(save.mock.calls.at(-1)?.[0].interview?.rounds[0]?.scored).toBeDefined())
  expect(save.mock.calls.at(-1)?.[0].evidence).toEqual(base.evidence)
  expect(chat.mock.calls.map(([share]) => share.interview)).toEqual(['mock', 'mock', 'mock', 'score'])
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
  const dialog = within(await screen.findByRole('dialog', { name: 'Interview pack' }))
  expect(dialog.getByRole('textbox', { name: 'Problem title' })).toHaveValue('Synthetic queue')
  await user.type(dialog.getByRole('spinbutton', { name: 'Minutes taken' }), '7')
  await user.click(dialog.getByRole('checkbox', { name: 'Solved' }))
  await user.click(dialog.getByRole('button', { name: 'Save attempt' }))
  expect(await dialog.findByText('Attempt saved.')).toBeVisible()
  await waitFor(() => expect(save.mock.calls.at(-1)?.[0].interview?.attempts).toHaveLength(2))
  expect(chat).not.toHaveBeenCalled()
  expect(lesson).not.toHaveBeenCalled()
})


test.each(['claude', 'codex'] as const)(
  '%s uses the chat lane for a pasted problem and With help stays through scoring', async (harness) => {
  const user = userEvent.setup()
  const problem = 'Input: A row of numbered tiles.\nOutput: The number of tiles in the row.'
  const { chat, save } = openRoom(enabled, (share) => share.interview === 'score'
    ? 'yes "return count"\nno ""\nno ""\nno ""'
    : 'Output: The number of tiles in the row.', harness)
  const launch = screen.getByRole('button', { name: 'Interview' })
  await user.click(launch)
  const pack = () => within(screen.getByRole('dialog', { name: 'Interview pack' }))
  await screen.findByRole('dialog', { name: 'Interview pack' })
  await user.selectOptions(pack().getByLabelText('Coding problem'), 'paste')
  await user.type(pack().getByRole('textbox', { name: 'Problem title (optional)' }), 'Sample row')
  await user.click(pack().getByRole('textbox', { name: 'Problem statement' }))
  await user.paste(problem)
  await user.click(pack().getByRole('button', { name: 'Start round' }))
  await user.click(pack().getByRole('button', { name: 'Finish section' }))
  expect(pack().getByText('Sample row')).toBeVisible()
  expect(chat).not.toHaveBeenCalled()
  await user.type(pack().getByRole('textbox', { name: 'Ask the interviewer' }), 'What should I return?{Enter}')
  await pack().findByText('Output: The number of tiles in the row.', { selector: '.interview-reply' })
  const selection = laneModels({ harness, models: {} })
  expect(chat.mock.calls[0]![0]).toMatchObject({ install: harness, model: selection.chat, interview: 'mock' })
  expect(JSON.parse(chat.mock.calls[0]![0].focus).problem).toEqual({ title: 'Sample row', prompt: problem })
  await user.type(pack().getByRole('textbox', { name: 'Ask the interviewer' }), 'Could you give me a hint?{Enter}')
  expect(pack().getByText(/With help/)).toBeVisible()
  expect(chat.mock.calls).toHaveLength(1)
  await user.type(pack().getByRole('textbox', { name: 'Code' }), 'return count')
  await user.keyboard('{Escape}')
  await user.click(launch)
  await screen.findByRole('dialog', { name: 'Interview pack' })
  await user.click(pack().getByRole('button', { name: 'Resume round' }))
  expect(pack().getByText(/With help/)).toBeVisible()
  expect(pack().getByRole('textbox', { name: 'Code' })).toHaveValue('return count')
  for (let i = 0; i < 3; i++) await user.click(pack().getByRole('button', { name: 'Finish section' }))
  await user.click(pack().getByRole('button', { name: 'Ask teacher to score' }))
  expect(await pack().findByText('Runnable unaided code · No')).toBeVisible()
  expect(chat.mock.calls[1]?.[0]).toMatchObject({ install: harness, model: selection.chat, interview: 'score' })
  await waitFor(() => expect(save.mock.calls.at(-1)?.[0].evidence).toEqual(base.evidence))
})
