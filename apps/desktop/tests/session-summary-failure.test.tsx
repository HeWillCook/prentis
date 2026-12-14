import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import type { StudioPort } from '../src/contracts'
import { Shell } from '../src/ui/Shell'

// The session summary loads when a visit ends. If that fails, leaving must still work: the
// learner reaches Subjects without the line, never stuck in the room.
vi.mock('../src/app/session', () => ({
  sessionSummary: () => {
    throw Error('The summary could not be built.')
  },
}))

test('a failing session summary never keeps the learner in the room', async () => {
  const user = userEvent.setup()
  const rows = [newSubject('s1', 'Statistics')]
  const port: StudioPort = {
    list: async () => rows.map((row) => ({ id: row.id, name: row.name })),
    load: async () => ({ data: rows[0]!, revision: 1 }),
    save: async (_data, revision) => revision + 1,
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (share) => share.focus,
    setup: async () => 'ready' as const,
    teach: async () => {
      throw Error('The teacher must not be contacted.')
    },
    cancel: async () => {},
  }
  render(<Shell mode="local" studio={port} />)
  await user.click(await screen.findByRole('button', { name: 'Statistics' }))
  await user.click(await screen.findByRole('button', { name: 'Subjects' }))
  expect(await screen.findByRole('heading', { name: 'Your subjects' })).toBeVisible()
  expect(screen.queryByText(/Last session/)).toBeNull()
})
