import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import {
  addModule,
  createActivityModule,
  newSubject,
} from '../src/app'
import {
  activity,
  bankEntry,
  blankWork,
  teacherModels,
  type Activity,
  type BankEntry,
  type StudioPort,
  type Subject,
} from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import { exampleBank } from '../src/ui/exampleBank'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const mseBeat = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Mean squared error by hand',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Compute the MSE for SSE = 84 and n - p = 2.',
          answerExpr: '42',
          why: 'MSE = SSE / (n - p) = 84 / 2.',
        },
      ],
    },
  ],
})

const mse: BankEntry = bankEntry.parse({
  id: 'b-mse',
  kind: 'formula',
  title: 'MSE',
  body: 'MSE = SSE / (n - p)',
  source: { kind: 'upload', label: 'Lecture 9 p.4', uploadId: 'u1', page: 4 },
  status: 'confirmed',
  by: 'learner',
  createdAt: 1,
  updatedAt: 1,
})

function withBeat(tool: Activity = mseBeat, bank: BankEntry[] = [mse]): Subject {
  let data = newSubject('stats-1', 'Statistics')
  data = addModule(data, createActivityModule('beat-1', tool, 10, [], 'agent', undefined, 0))
  const intro = data.threads[0]!.entries[0]!
  data = {
    ...data,
    threads: data.threads.map((thread) =>
      thread.id === data.active
        ? { ...thread, entries: [{ ...intro, tool, work: { ...blankWork, beat: { stage: 0 } } }] }
        : thread,
    ),
  }
  return { ...data, bank }
}

function room(data: Subject) {
  let lastSaved: Subject | undefined
  let revision = 1
  const saves = new Map<string, () => Promise<number | null>>()
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data, revision: 1 }),
    save: async (next) => {
      lastSaved = next
      return ++revision
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => {
      throw new Error('The teacher must not be contacted.')
    },
    teach: async () => {
      throw new Error('The teacher must not be contacted.')
    },
    cancel: async () => {},
  }
  render(
    <StudyRoom
      port={port}
      saves={saves}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data, revision: 1 }}
      model={teacherModels[0]}
      install="local"
      setup={() => {}}
      home={() => {}}
    />,
  )
  return {
    async flush() {
      await saves.get(data.id)?.()
      return lastSaved
    },
  }
}

test('⌘O browses bank entries, searches titles, and opens the exact id when titles match', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: exampleBank,
  }
  room(data)
  await user.keyboard('{Meta>}o{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Open' })
  // Browsing without a query shows the actual Bank entries, seeded formulas included.
  expect(within(dialog).getByRole('option', { name: /Standard error of the mean/ })).toBeVisible()
  expect(within(dialog).getAllByRole('option', { name: /Two-sided 100\(1 - α\)% CI on μ/ })).toHaveLength(2)

  await user.type(within(dialog).getByRole('combobox'), 'Two-sided 100')
  const matching = within(dialog).getAllByRole('option', { name: /Two-sided 100\(1 - α\)% CI on μ/ })
  expect(matching).toHaveLength(2)
  // The second matching title is vc-dup-ci, even though both options share a title.
  await user.click(matching[1]!)

  await waitFor(() => {
    const chosen = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-dup-ci"]')
    expect(chosen?.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'true')
    expect(chosen).toHaveTextContent(/Use when the population standard deviation is known\./)
  })
  const other = document.querySelector<HTMLElement>('[data-bank-entry-id="vc-working-ci"]')
  expect(other?.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'false')
})

test('opening a bank entry from ⌘O during an open Beat attempt records reference help', async () => {
  const user = userEvent.setup()
  const { flush } = room(withBeat())
  await user.keyboard('{Meta>}o{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Open' })
  await user.type(within(dialog).getByRole('combobox'), 'MSE')
  await user.keyboard('{Enter}')

  await waitFor(() => {
    const node = document.querySelector<HTMLElement>('[data-bank-entry-id="b-mse"]')
    expect(node?.querySelector('button.bank-module-toggle')).toHaveAttribute('aria-expanded', 'true')
  })
  await waitFor(async () => {
    const saved = await flush()
    expect(saved?.pendingHelp?.reference).toBe(true)
  })
})

test('searching during an open attempt offers kept bank entries and not suggestions', async () => {
  const user = userEvent.setup()
  const suggested: BankEntry = bankEntry.parse({
    ...mse,
    id: 'b-mse-rule',
    title: 'MSE rule of thumb',
    body: 'The MSE usually lands under 5 here.',
    source: { kind: 'teacher', label: 'From the teacher' },
    status: 'unverified',
    by: 'teacher',
  })
  room(withBeat(mseBeat, [mse, suggested]))
  await user.keyboard('{Meta>}o{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Open' })
  const box = within(dialog).getByRole('combobox')
  await user.type(box, 'MSE rule')
  expect(within(dialog).queryByRole('option', { name: /MSE rule of thumb/ })).not.toBeInTheDocument()
  await user.clear(box)
  await user.type(box, 'MSE')
  expect(within(dialog).getByRole('option', { name: /^MSE/ })).toBeVisible()
})

test('Bank references stay local and are not offered as teacher card mentions', async () => {
  const user = userEvent.setup()
  room(withBeat())
  const composer = await screen.findByLabelText('Ask the teacher')
  await user.type(composer, '@MSE')
  expect(screen.queryByRole('option', { name: /MSE.*Bank/ })).toBeNull()
  await user.clear(composer)
  await user.keyboard('{Meta>}o{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Open' })
  await user.type(within(dialog).getByRole('combobox'), 'MSE')
  expect(within(dialog).getByRole('option', { name: /MSE.*Bank/ })).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Shift>}{Enter}{/Shift}')
  expect(composer).toHaveValue('')
})
