import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import type { BankEntry, StudioPort, Subject } from '../src/contracts'
import { Shell } from '../src/ui/Shell'

// The session summary (LA28): leaving a subject says once what the visit changed, on the
// Subjects screen, and nothing about it is stored or sent.

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'unverified',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function subject(id: string, name: string, over: Partial<Subject> = {}): Subject {
  return { ...newSubject(id, name), ...over }
}

function studio(rows: Subject[], failSave = false) {
  const user = userEvent.setup()
  const teach = vi.fn<StudioPort['teach']>(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const cancel = vi.fn(async () => {})
  const port: StudioPort = {
    list: async () => rows.map((row) => ({ id: row.id, name: row.name })),
    load: async (id) => {
      const row = rows.find((candidate) => candidate.id === id)
      if (!row) throw Error('That subject is gone.')
      return { data: row, revision: 1 }
    },
    save: async (data, revision) => {
      if (failSave) throw Error('The disk is busy.')
      const at = rows.findIndex((row) => row.id === data.id)
      if (at < 0) rows.push(data)
      else rows[at] = data
      return revision + 1
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    preview: async (share) => share.focus,
    setup: async () => 'ready' as const,
    teach,
    cancel,
  }
  render(<Shell mode="local" studio={port} />)
  return { user, teach }
}

// The learner's own acts: open the subject, confirm one kept fact, then close the subject.
async function confirmAndLeave(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('button', { name }))
  await user.click(screen.getByRole('button', { name: 'Artifacts' }))
  await user.click(screen.getByRole('button', { name: /^Bank/ }))
  await user.click(await screen.findByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(screen.getByText('Bank entry confirmed. Undo is in History.')).toBeVisible())
  await user.click(screen.getByRole('button', { name: 'Subjects' }))
}

test('leaving after confirming an entry shows one line, and Dismiss removes it', async () => {
  const { user, teach } = studio([
    subject('s1', 'Statistics', { bank: [entry()] }),
    subject('s2', 'Physics'),
  ])
  await confirmAndLeave(user, 'Statistics')
  const line = await screen.findByText(/Last session/)
  // The line is a polite live region, filled after the Subjects screen appears, so a screen
  // reader hears it rather than finding it already silent.
  expect(line).toHaveAttribute('role', 'status')
  expect(line).toHaveTextContent('1 entry confirmed')
  expect(line).toHaveTextContent(/next review/)
  expect(line.querySelector('[data-time]')).not.toBeNull()
  await user.click(screen.getByRole('button', { name: 'Dismiss last session' }))
  expect(screen.queryByText(/Last session/)).toBeNull()
  expect(teach).not.toHaveBeenCalled()
})

test('leaving without saving names only what reached the disk', async () => {
  const { user } = studio([subject('s1', 'Statistics', { bank: [entry()] })], true)
  await user.click(await screen.findByRole('button', { name: 'Statistics' }))
  await user.click(screen.getByRole('button', { name: 'Artifacts' }))
  await user.click(screen.getByRole('button', { name: /^Bank/ }))
  await user.click(await screen.findByRole('button', { name: 'Confirm' }))
  // The save failed, so leaving asks first; giving up the unsaved work must not report it.
  await user.click(screen.getByRole('button', { name: 'Subjects' }))
  await user.click(await screen.findByRole('button', { name: 'Leave without saving' }))
  await screen.findByRole('heading', { name: 'Your subjects' })
  expect(screen.queryByText(/Last session/)).toBeNull()
  expect(screen.queryByText(/entry confirmed/)).toBeNull()
})

test('opening another subject clears the line', async () => {
  const { user } = studio([
    subject('s1', 'Statistics', { bank: [entry()] }),
    subject('s2', 'Physics'),
  ])
  await confirmAndLeave(user, 'Statistics')
  expect(await screen.findByText(/Last session/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Physics' }))
  await screen.findByRole('button', { name: 'Subjects' })
  await user.click(screen.getByRole('button', { name: 'Subjects' }))
  await waitFor(() => expect(screen.queryByText(/Last session/)).toBeNull())
  expect(screen.getByRole('heading', { name: 'Your subjects' })).toBeVisible()
})

test('a subject with clocks off keeps the change and drops the next review', async () => {
  const { user } = studio([
    subject('s1', 'Statistics', { bank: [entry()], access: { clock: false } }),
  ])
  await confirmAndLeave(user, 'Statistics')
  const line = await screen.findByText(/Last session/)
  expect(line).toHaveTextContent('1 entry confirmed')
  expect(line).not.toHaveTextContent(/next review/)
  expect(line.querySelector('[data-time]')).toBeNull()
})
