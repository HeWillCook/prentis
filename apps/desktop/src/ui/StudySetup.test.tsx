import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import type { Connection, StudioPort, TeacherModel } from '../contracts'
import { Setup } from './StudySetup'

function Harness({ setup, start = 'gemini-4-neon-medium' }: { setup: StudioPort['setup']; start?: TeacherModel }) {
  const [model, changeModel] = useState<TeacherModel>(start)
  const port = { setup, cancel: async () => {} } as unknown as StudioPort
  return (
    <Setup port={port} install="local" choose={() => {}} model={model} changeModel={changeModel}
      connected={() => {}} offline={() => {}} close={() => {}} />
  )
}

test('teacher and reasoning are separate keyboard choices that compose one model', async () => {
  const user = userEvent.setup()
  const setup = vi.fn(async (): Promise<Connection> => 'ready')
  render(<Harness setup={setup} />)
  const teacher = screen.getByRole('radiogroup', { name: 'Teacher' })
  const effort = screen.getByRole('radiogroup', { name: 'Reasoning' })
  expect(within(teacher).getByRole('radio', { name: /Gemini 4 Neon/ })).toBeChecked()
  expect(within(effort).getByRole('radio', { name: /Balanced/ })).toBeChecked()

  await user.click(within(teacher).getByRole('radio', { name: /Claude Sonnet 5\.5/ }))
  await user.click(within(effort).getByRole('radio', { name: /Quick/ }))
  // Arrow keys move within a group without leaving it.
  await user.keyboard('{ArrowRight}')
  expect(within(effort).getByRole('radio', { name: /Balanced/ })).toBeChecked()
  await user.keyboard('{ArrowLeft}')
  expect(within(teacher).getByRole('radio', { name: /Claude Sonnet 5\.5/ })).toBeChecked()

  await user.click(screen.getByRole('button', { name: 'Check connection' }))
  expect(setup).toHaveBeenLastCalledWith('local', 'check', 'claude-sonnet-5-5-low')
  expect(screen.getByText(/Anthropic’s commercial terms also apply/)).toBeVisible()
  expect(await screen.findByText(/Claude quota available/)).toBeVisible()
})

test('Carbon has no Thorough setting, so choosing it from Thorough lands on Balanced', async () => {
  const user = userEvent.setup()
  render(<Harness setup={async () => 'ready'} start="gemini-4-neon-high" />)
  await user.click(screen.getByRole('radio', { name: /Gemini 4 Carbon/ }))
  expect(screen.getByRole('radio', { name: /Balanced/ })).toBeChecked()
  expect(screen.getByRole('radio', { name: /Thorough/ })).toBeDisabled()
  await user.click(screen.getByRole('radio', { name: /Gemini 4 Hydrogen/ }))
  expect(screen.getByRole('radio', { name: /Thorough/ })).toBeEnabled()
})

test('every teacher shows a reply speed in words, and changing it asks for a fresh check', async () => {
  const user = userEvent.setup()
  render(<Harness setup={async () => 'quota'} start="gemini-4-hydrogen-low" />)
  const fastest = screen.getByRole('radio', { name: /Gemini 4 Hydrogen/ })
  expect(fastest).toHaveAccessibleDescription(/fastest/i)
  await user.click(screen.getByRole('button', { name: 'Check connection' }))
  expect(await screen.findByText(/No Gemini quota left/)).toBeVisible()
  await user.click(screen.getByRole('radio', { name: /Claude Sonnet 5\.5/ }))
  expect(screen.queryByText(/No Gemini quota left/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Check connection' })).toBeEnabled()
})
