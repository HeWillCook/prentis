import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import type { TeacherChoice } from '../src/app'
import type { Harness, StudioPort } from '../src/contracts'
import { Setup } from '../src/ui/TeacherSetup'

function harnessPort(result: Awaited<ReturnType<StudioPort['setup']>> = 'ready') {
  return {
    list: async () => [],
    load: async () => {
      throw new Error('not used')
    },
    save: async () => 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: vi.fn(async () => result),
    preview: async () => '',
    teach: async () => '',
    cancel: async () => {},
  } satisfies StudioPort
}

function Picker({ port, start, marked }: { port: StudioPort; start?: TeacherChoice; marked?: (h: Harness, ok: boolean) => void }) {
  const [choice, setChoice] = useState<TeacherChoice>(start ?? { harness: 'antigravity', models: {} })
  const [connected, setConnected] = useState<Harness[]>(['antigravity'])
  return (
    <Setup
      port={port}
      install="local"
      choose={() => {}}
      choice={choice}
      changeChoice={setChoice}
      connectedTeachers={connected}
      markConnected={(h, ok) => {
        marked?.(h, ok)
        setConnected((c) => (ok ? [...new Set([...c, h])] : c.filter((x) => x !== h)))
      }}
      connected={() => {}}
      offline={() => {}}
      close={() => {}}
    />
  )
}

test('one choice of app shows each feature on its recommended model', async () => {
  const user = userEvent.setup()
  render(<Picker port={harnessPort()} />)
  const group = screen.getByRole('radiogroup', { name: 'Teacher app' })
  expect(within(group).getByRole('radio', { name: /Antigravity/ })).toBeChecked()
  expect(within(group).getByRole('radio', { name: /Antigravity/ })).toHaveTextContent('Connected')
  const plan = screen.getByRole('region', { name: 'Recommended for your plan' })
  expect(plan).toHaveTextContent('LessonsGemini 4 NeonRecommended')
  expect(plan).toHaveTextContent('CheckpointsGemini 4 HydrogenRecommended')
  // Arrow keys move between apps, as in any radio group, and the plan follows.
  within(group).getByRole('radio', { name: /Antigravity/ }).focus()
  await user.keyboard('{ArrowRight}')
  expect(within(group).getByRole('radio', { name: /Claude Code/ })).toHaveFocus()
  expect(within(group).getByRole('radio', { name: /Claude Code/ })).toBeChecked()
  expect(plan).toHaveTextContent('LessonsClaude Sonnet 5.5Recommended')
  expect(plan).toHaveTextContent('Module chatClaude Haiku 5.5Recommended')
  expect(screen.queryByText('Install or change Antigravity CLI')).toBeNull()
  expect(screen.getByText(/Anthropic handles interactions/)).toBeVisible()
  await user.keyboard('{ArrowRight}')
  // Codex can't read folders with its shell off, and says so instead of naming a model.
  expect(plan).toHaveTextContent('Folder lessonsNot available')
  expect(plan).toHaveTextContent(/Codex can’t read a subject folder/)
})

test('changing a model is one disclosure away and can go back to the recommendations', async () => {
  const user = userEvent.setup()
  render(<Picker port={harnessPort()} start={{ harness: 'claude', models: {} }} />)
  await user.click(screen.getByText('Change models'))
  await user.selectOptions(screen.getByLabelText('Lessons'), 'claude-opus-5-5')
  const plan = screen.getByRole('region', { name: 'Your models' })
  expect(plan).toHaveTextContent('LessonsClaude Opus 5.5Your choice')
  expect(plan).toHaveTextContent('Folder lessonsClaude Sonnet 5.5Recommended')
  await user.click(screen.getByText('Use the recommendations'))
  expect(screen.getByRole('region', { name: 'Recommended for your plan' })).toHaveTextContent('LessonsClaude Sonnet 5.5')
})

test('checking a plan asks the host for that CLI and records whether it connected', async () => {
  const user = userEvent.setup()
  const port = harnessPort('signedOut')
  const marked = vi.fn()
  render(<Picker port={port} start={{ harness: 'codex', models: {} }} marked={marked} />)
  await user.click(screen.getByText('Check connection'))
  expect(port.setup).toHaveBeenCalledWith('codex', 'check')
  expect(marked).toHaveBeenCalledWith('codex', false)
  expect(screen.getByRole('status')).toHaveTextContent(/Prentis keeps its own sign-in/)
  await user.click(screen.getByText('Sign in with ChatGPT'))
  expect(port.setup).toHaveBeenLastCalledWith('codex', 'login')
})
