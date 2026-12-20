import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { examItems, newSubject, proposeExamQuestions, startSitting } from '../src/app'
import { bankEntry, type StudioPort, type Subject } from '../src/contracts'
import { SubjectExport } from '../src/ui/SubjectExport'

// Every fixture is invented. Nothing is written until the learner presses export and picks a
// folder; the card hands the host only the built names and text.

function subject(): Subject {
  const data = newSubject('ex', 'Stats')
  return {
    ...data,
    bank: [
      bankEntry.parse({ id: 'b1', kind: 'formula', title: 'Standard error', body: '\\sigma/\\sqrt{n}', topic: 'Sampling', source: { kind: 'learner', label: 'Typed it in' }, status: 'confirmed', by: 'learner', createdAt: 1, updatedAt: 1 }),
    ],
  }
}

const port = (exportSubject?: StudioPort['exportSubject']) => ({ exportSubject }) as unknown as StudioPort

test('the card previews the files and exports only when asked', async () => {
  const user = userEvent.setup()
  const exportSubject = vi.fn(async () => '/Users/me/Notes/Stats (Prentis)')
  render(<SubjectExport data={subject()} port={port(exportSubject)} close={() => {}} />)
  const files = screen.getByRole('list', { name: 'Files in the export' })
  expect(within(files).getAllByRole('button').map((b) => b.textContent)).toEqual(['README.md', 'Cheat sheet.md'])
  expect(screen.getByLabelText('Preview of Cheat sheet.md')).toHaveTextContent('\\sigma/\\sqrt{n}')
  expect(exportSubject).not.toHaveBeenCalled()
  await user.click(within(files).getByRole('button', { name: 'README.md' }))
  expect(screen.getByLabelText('Preview of README.md')).toHaveTextContent('Stats')
  await user.click(screen.getByRole('button', { name: 'Choose a folder and export' }))
  expect(exportSubject).toHaveBeenCalledTimes(1)
  const [folder, sent] = exportSubject.mock.calls[0] as unknown as [string, { name: string; text: string }[]]
  expect(folder).toBe('Stats (Prentis)')
  expect(sent.map((f) => Object.keys(f).sort())).toEqual([['name', 'text'], ['name', 'text']])
  expect(await screen.findByRole('status')).toHaveTextContent('Exported 2 files to /Users/me/Notes/Stats (Prentis).')
})

test('cancelling the folder picker writes nothing and says so', async () => {
  const user = userEvent.setup()
  render(<SubjectExport data={subject()} port={port(async () => null)} close={() => {}} />)
  await user.click(screen.getByRole('button', { name: 'Choose a folder and export' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Export cancelled. Nothing was written.')
})

test('a host refusal is shown, and export is unavailable outside the desktop app or in a sitting', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<SubjectExport data={subject()} port={port(async () => { throw 'Couldn’t open that folder.' })} close={() => {}} />)
  await user.click(screen.getByRole('button', { name: 'Choose a folder and export' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t open that folder.')
  unmount()

  const second = render(<SubjectExport data={subject()} port={port()} close={() => {}} />)
  expect(screen.getByRole('button', { name: 'Choose a folder and export' })).toBeDisabled()
  expect(screen.getByText('Exporting needs the desktop app.')).toBeInTheDocument()
  second.unmount()

  const clock = () => ({ now: 1, day: '2026-12-14', id: () => crypto.randomUUID() })
  const withExam = proposeExamQuestions({ ...subject(), contract: { exam: { date: '2026-12-20' } }, sources: [{ id: 'final', name: 'Practice final.pdf', count: 1, gaps: 0 }] }, 'final', [{ stem: 'Q', key: '1', answer: 'number' }], clock()).data
  const sitting = startSitting(withExam, clock(), { itemIds: examItems(withExam, 'final').map((i) => i.id) })
  expect(sitting.reason).toBeUndefined()
  const exportSubject = vi.fn()
  render(<SubjectExport data={sitting.data} port={port(exportSubject)} close={() => {}} />)
  expect(screen.getByRole('alert')).toHaveTextContent(/sitting/i)
  expect(screen.getByRole('button', { name: 'Choose a folder and export' })).toBeDisabled()
})
