import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { addModule, createReferenceModule, laneModels, newSubject, switchTo, type TeacherChoice } from '../src/app'
import type { Harness, Share, StudioPort, Subject } from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import { TeacherSwitch } from '../src/ui/TeacherSwitch'

// ADR 15: a plan that is out of usage or signed out is named in the turn, the draft stays, and
// another plan the learner already connected is offered. Switching is the learner's click.
function Room({ port, connected, subject }: { port: StudioPort; connected: Harness[]; subject?: Subject }) {
  const [choice, setChoice] = useState<TeacherChoice>({ harness: 'antigravity', models: {} })
  const lanes = laneModels(choice)
  const data: Subject = subject ?? { ...newSubject('s1', 'Statistics'), threads: newSubject('s1', 'Statistics').threads.map((t) => ({ ...t, draft: 'Why n−1?' })) }
  return (
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data, revision: 1 }}
      model={lanes.lesson}
      install={choice.harness === 'antigravity' ? 'local' : choice.harness}
      teacher={{ choice, lanes, connected, switchTo: (h) => setChoice((c) => switchTo(c, h)) }}
      setup={vi.fn()}
      home={vi.fn()}
    />
  )
}

function port(teach: StudioPort['teach']) {
  return {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data: newSubject('s1', 'Statistics'), revision: 0 })),
    save: vi.fn(async (_d: Subject, revision: number) => revision + 1),
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: vi.fn(async (_share: Share) => '{}'),
    teach: vi.fn(teach),
    cancel: vi.fn(async () => {}),
  } satisfies StudioPort
}

test('out of quota keeps the draft and offers a connected plan without switching by itself', async () => {
  const user = userEvent.setup()
  const studio = port(async () => {
    throw 'Out of quota: your plan has no usage left for this teacher right now.'
  })
  render(<Room port={studio} connected={['antigravity', 'claude']} />)
  const composer = await screen.findByLabelText('Ask the teacher')
  await waitFor(() => expect(composer).toHaveValue('Why n−1?'))
  await user.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(/Antigravity says your plan has no usage left/)).toBeVisible()
  expect(studio.teach).toHaveBeenCalledTimes(1)
  expect(studio.preview.mock.calls[0]![0].model).toBe('gemini-4-neon-medium')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('Why n−1?')
  // The offer names the plan and model; nothing was resent.
  expect(screen.getByText(/also connected to Claude Code on your Claude plan\. It would use Claude Sonnet 5\.5/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: /Switch to Claude Code/ }))
  expect(studio.teach).toHaveBeenCalledTimes(1)
  expect(await screen.findByText(/Now using Claude Code/)).toBeVisible()
  // The next send is the learner's, on the new plan's recommended lesson model.
  studio.teach.mockResolvedValueOnce(JSON.stringify({ text: 'Because one degree of freedom is used.' }))
  await user.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(studio.teach).toHaveBeenCalledTimes(2))
  const share = studio.preview.mock.calls.at(-1)![0]
  expect(share.install).toBe('claude')
  expect(share.model).toBe('claude-sonnet-5-5')
})

test('with no other connected plan, signed out is named and nothing is offered', async () => {
  const user = userEvent.setup()
  const studio = port(async () => {
    throw 'Signed out: sign in to this teacher again in Teacher settings.'
  })
  render(<Room port={studio} connected={['antigravity']} />)
  const composer = await screen.findByLabelText('Ask the teacher')
  await waitFor(() => expect(composer).toHaveValue('Why n−1?'))
  await user.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(/Antigravity is signed out/)).toBeVisible()
  expect(screen.queryByRole('button', { name: /Switch to/ })).toBeNull()
})

test('any other failure keeps the old message and offers no switch', async () => {
  const user = userEvent.setup()
  const studio = port(async () => {
    throw 'The teacher could not finish. Check sign-in, quota and connection, then retry.'
  })
  render(<Room port={studio} connected={['antigravity', 'codex']} />)
  const composer = await screen.findByLabelText('Ask the teacher')
  await waitFor(() => expect(composer).toHaveValue('Why n−1?'))
  await user.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(/No usable reply/)).toBeVisible()
  expect(screen.queryByRole('button', { name: /Switch to/ })).toBeNull()
})

test('module chat names a used-up plan, keeps the question in the chat and offers the chat model', async () => {
  const user = userEvent.setup()
  const studio = {
    ...port(async () => '{}'),
    previewChat: vi.fn(async (_share: Share) => '{}'),
    chat: vi.fn(async (_share: Share, _approved: string): Promise<string> => {
      throw 'Out of quota: your plan has no usage left for this teacher right now.'
    }),
  }
  const subject = addModule(newSubject('s1', 'Statistics'), createReferenceModule('ref', { title: 'Formula sheet', sections: [{ id: 'a', heading: 'Basics', body: 'Variance' }] }, 1))
  render(<Room port={studio} connected={['antigravity', 'codex']} subject={subject} />)
  await user.click(await screen.findByRole('button', { name: 'Chat about Formula sheet' }))
  await user.type(screen.getByLabelText('Question about Formula sheet'), 'Why square it?{Enter}')
  const tile = screen.getByRole('article', { name: 'Formula sheet' })
  expect(await within(tile).findByText(/Antigravity says your plan has no usage left/)).toBeVisible()
  expect(within(tile).getByText(/Your question is saved in this chat/)).toBeVisible()
  expect(within(tile).getByText('Why square it?')).toBeVisible()
  expect(studio.chat.mock.calls[0]![0].model).toBe('gemini-4-hydrogen-medium')
  expect(within(tile).getByText(/also connected to Codex on your ChatGPT plan\. It would use GPT-6 Luna/)).toBeVisible()
  await user.click(within(tile).getByRole('button', { name: /Switch to Codex/ }))
  expect(studio.chat).toHaveBeenCalledTimes(1)
  expect(await screen.findByText(/Now using Codex\. Ask again in this chat/)).toBeVisible()
  studio.chat.mockResolvedValueOnce('Squares keep it positive.')
  await user.type(within(tile).getByLabelText('Question about Formula sheet'), 'Why square it?{Enter}')
  await waitFor(() => expect(studio.chat).toHaveBeenCalledTimes(2))
  expect(studio.chat.mock.calls[1]![0].install).toBe('codex')
  expect(studio.chat.mock.calls[1]![0].model).toBe('gpt-6-luna')
})

test('an offer from before a switch disappears once the learner is on another teacher', () => {
  const choice: TeacherChoice = { harness: 'claude', models: {} }
  const teacher = { choice, lanes: laneModels(choice), connected: ['antigravity', 'claude'] as Harness[], switchTo: vi.fn() }
  // Antigravity ran out in one place; the learner already switched to Claude Code elsewhere.
  const { container } = render(<TeacherSwitch teacher={teacher} trouble={{ issue: 'quota', lane: 'chat', harness: 'antigravity' }} switched={vi.fn()} />)
  expect(container).toBeEmptyDOMElement()
})
