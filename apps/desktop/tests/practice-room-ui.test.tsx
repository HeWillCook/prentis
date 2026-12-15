import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { beatTaskKey, changeMain, evidenceTaskId, localEntry, newSubject } from '../src/app'
import { beat, blankWork, subject, type Beat, type EvidenceRecord, type StudioPort, type Subject } from '../src/contracts'
import { Shell } from '../src/ui/Shell'
// The room's own source, read as text: the only way to show the card is a lazy import and
// never part of the room's first load.
import paletteSource from '../src/app/palette.ts?raw'
import studyRoomSource from '../src/ui/StudyRoom.tsx?raw'
import { localDay } from '../src/ui/clock'

// The Practice card through the real room: one local command, one local answer, and a bank
// lookup that counts exactly as it does in a Beat.

const dayMs = 86_400_000
const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

const tool: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Linear models',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Find the residual for x = 2.',
          answerExpr: '1',
          why: 'The line gives 3, so 4 - 3 = 1.',
          variants: [
            { prompt: 'Find the residual for x = 3.', answerExpr: '2', why: 'The line gives 4, so 6 - 4 = 2.' },
            { prompt: 'Find the residual for x = 4.', answerExpr: '3', why: 'The line gives 5, so 8 - 5 = 3.' },
          ],
        },
      ],
    },
  ],
})

const baseTask = evidenceTaskId(beatTaskKey(tool, 0, 0, 'Find the residual for x = 2.'))
const firstVariantTask = evidenceTaskId(beatTaskKey(tool, 0, 0, 'Find the residual for x = 3.'))

const journey = {
  steps: [{ id: 'linear', topic: 'Linear models', task: 'Find the residual', minutes: 5 }],
  next: 'linear',
  reason: 'Start here.',
  accepted: 1,
  archived: [],
}

// Due is derived from the room's real clock, so this fixture is written against it.
function reviewSubject({
  evidence: withEvidence = true,
  bank: withBank = true,
  bankDue = false,
} = {}): Subject {
  const now = Date.now()
  const board = changeMain({ ...newSubject('stats', 'Stats'), topics: ['Linear models'], journey }, {
    entries: [localEntry(), { ...localEntry(tool), topicId: 'linear', work: { ...blankWork, beat: { stage: 0 } } }],
    current: 1,
  })
  const evidence: EvidenceRecord[] = withEvidence
    ? [
        {
          id: 'e1',
          thread: 'first',
          at: now - 8 * dayMs,
          day: localDay(new Date(now - 8 * dayMs)),
          topicId: 'linear',
          board: 1,
          step: 0,
          task: baseTask,
          result: 'match',
          keyed: true,
          help: none,
        },
      ]
    : []
  return {
    ...board,
    evidence,
    bank: withBank ? [
      {
        id: 'b1',
        kind: 'formula',
        title: 'MSE',
        body: 'MSE = SSE / (n - p)',
        source: { kind: 'learner', label: 'My notes' },
        status: 'confirmed',
        by: 'learner',
        createdAt: now - 10 * dayMs,
        // A kept entry never drilled is due the day after confirmation. `bankDue` writes the
        // confirmation ten days back so the bank item is waiting alongside the Beat's.
        updatedAt: bankDue ? now - 10 * dayMs : now,
      },
    ] : [],
  }
}

function enter(initial: Subject) {
  const user = userEvent.setup()
  let saved = initial
  const teach = vi.fn<StudioPort['teach']>(async () => JSON.stringify({ text: 'Here is how.' }))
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
    cancel: vi.fn(async () => {}),
  }
  render(<Shell mode="local" studio={port} />)
  return { user, teach, preview, saved: () => saved }
}

test('/review opens the card on today’s items, and ⌘K in the answer field records reference', async () => {
  const { user, teach, preview, saved } = enter(reviewSubject())
  await user.click(await screen.findByRole('button', { name: 'Stats' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/review{Enter}')

  expect(await screen.findByRole('heading', { name: 'Review' })).toBeVisible()
  expect(screen.getByText('Item 1 of 1')).toBeVisible()
  expect(screen.getByText(/Find the residual for x = 3/)).toBeVisible()
  // Opening and answering are local: the teacher is never asked and nothing is previewed.
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()

  const field = screen.getByLabelText('Final answer')
  await user.type(field, '2')
  await user.keyboard('{Meta>}k{/Meta}')
  const palette = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.type(within(palette).getByRole('combobox'), 'mse')
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('complementary', { name: /Bank · MSE/ })).toBeVisible()
  // The card records the reference itself, so no pending help is left on the board.
  expect(saved().pendingHelp).toBeUndefined()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  await user.keyboard('{Enter}')
  await waitFor(() => {
    const written = saved().evidence?.at(-1)
    expect(written?.task).toBe(firstVariantTask)
    expect(written?.result).toBe('match')
    expect(written?.help.reference).toBe(true)
    // A reference is help, so it is not independent again after 7 days.
    expect(written?.retention).toBeUndefined()
  })
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()

  await user.keyboard('{Enter}')
  // A right that read the bank counts under "with reference", never as right.
  expect(await screen.findByText(/1 done · 0 right · 1 with reference/)).toBeVisible()
  const card = screen.getByRole('region', { name: 'Review' })
  // One landmark: the shell is a slot, not a second labelled region around the card.
  expect(screen.queryByRole('region', { name: 'Practice' })).not.toBeInTheDocument()
  await user.click(within(card).getAllByRole('button', { name: 'Close' }).at(-1)!)
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Review' })).not.toBeInTheDocument())
  expect(teach).not.toHaveBeenCalled()
})

test('a parity-sheet entry looked up on the Practice card does not count as reference', async () => {
  const { user, saved } = enter({
    ...reviewSubject(),
    sheet: { entryIds: ['b1'], updatedAt: 1 },
  })
  await user.click(await screen.findByRole('button', { name: 'Stats' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/review{Enter}')

  const field = await screen.findByLabelText('Final answer')
  await user.type(field, '2')
  await user.keyboard('{Meta>}k{/Meta}')
  const palette = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.type(within(palette).getByRole('combobox'), 'mse')
  await user.keyboard('{Enter}')
  const card = await screen.findByRole('complementary', { name: /Bank · MSE/ })
  expect(within(card).getByText("Already checked: this lookup doesn't count.")).toBeVisible()

  await user.keyboard('{Escape}')
  await user.keyboard('{Enter}')
  await waitFor(() => {
    const written = saved().evidence?.at(-1)
    expect(written?.task).toBe(firstVariantTask)
    expect(written?.result).toBe('match')
    expect(written?.help.reference).toBeUndefined()
    expect(written?.retention).toBe(true)
  })
})

test('a lookup still open when the learner leaves the card does not mark the next visit', async () => {
  const { user, saved } = enter(reviewSubject())
  await user.click(await screen.findByRole('button', { name: 'Stats' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/review{Enter}')

  const field = await screen.findByLabelText('Final answer')
  await user.type(field, '2')
  await user.keyboard('{Meta>}k{/Meta}')
  const palette = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.type(within(palette).getByRole('combobox'), 'mse')
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('complementary', { name: /Bank · MSE/ })).toBeVisible()

  // Walking away with the entry open drops it with the card.
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await user.click(screen.getByRole('button', { name: 'Learn' }))
  expect(await screen.findByLabelText('Final answer')).toBeInTheDocument()
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument()

  await user.type(screen.getByLabelText('Final answer'), '2{Enter}')
  await waitFor(() => {
    const written = saved().evidence?.at(-1)
    expect(written?.task).toBe(firstVariantTask)
    expect(written?.result).toBe('match')
    // Nobody read anything on this attempt, so it is not a reference and it can retain.
    expect(written?.help.reference).toBeUndefined()
    expect(written?.retention).toBe(true)
  })
})

test('a bank item answered in review leaves the drill chip the desk drill leaves', async () => {
  const { user, saved } = enter(reviewSubject({ bankDue: true }))
  await user.click(await screen.findByRole('button', { name: 'Stats' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/review{Enter}')
  expect(await screen.findByText('Item 1 of 2')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Later' }))
  expect(await screen.findByText('Item 2 of 2')).toBeVisible()
  await user.type(screen.getByLabelText('Your answer'), 'MSE = SSE / (n - p){Enter}')
  expect(await screen.findByText('Correct')).toBeVisible()
  // The drill's saved change is not dropped: it leaves the same chip in History.
  expect(await screen.findByText('Drilled 1 entry')).toBeVisible()
  await waitFor(() => expect(saved().bank?.[0]?.drill).toMatchObject({ outcome: 'correct', step: 1 }))
})

test('/review with nothing due opens the card, says so once, and puts Close first', async () => {
  const { user } = enter(reviewSubject({ evidence: false, bank: false }))
  await user.click(await screen.findByRole('button', { name: 'Stats' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/review{Enter}')
  expect(await screen.findByText('Nothing due today.')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Review' })).toBeVisible()
  expect(screen.getAllByRole('button', { name: 'Close' }).at(-1)).toHaveFocus()
})

test('the card is its own lazy chunk, never part of the room’s first load', () => {
  expect(studyRoomSource).toMatch(/lazy\(\(\) => import\('\.\/PracticeCard'\)/)
  expect(studyRoomSource).not.toMatch(/from '\.\/PracticeCard'/)
  // The command it answers to is local, so /review can never message the teacher.
  expect(paletteSource).toMatch(/slash: 'review', title: 'Start today’s review', uses: 'local'/)
})

test('Open in Bank from the Practice card reveals once and consumes the reveal on remount', async () => {
  const { user, saved } = enter(reviewSubject({ evidence: false, bankDue: true }))
  await user.click(await screen.findByRole('button', { name: 'Stats' }))
  const box = await screen.findByLabelText('Ask the teacher')
  await user.type(box, '/review{Enter}')
  expect(await screen.findByText('Recall · from your bank')).toBeVisible()

  const field = screen.getByLabelText('Your answer')
  await user.click(field)
  await user.keyboard('{Meta>}k{/Meta}')
  const palette = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.type(within(palette).getByRole('combobox'), 'mse')
  await user.keyboard('{Enter}')
  const card = await screen.findByRole('complementary', { name: /Bank · MSE/ })
  await user.click(within(card).getByRole('button', { name: 'Open in Bank' }))

  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())

  await user.click(screen.getByRole('button', { name: 'Hide workbench' }))
  await user.click(await screen.findByRole('button', { name: 'Show workbench' }))
  const again = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const againModule = again.closest('[data-tile-id]') as HTMLElement
  const againToggle = within(againModule)
    .getByRole('article', { name: 'MSE' })
    .querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(againToggle).toHaveAttribute('aria-expanded', 'false')
  expect(againToggle).not.toHaveFocus()
  expect(saved().sheet).toBeUndefined()
})
