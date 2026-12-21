import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import {
  buildMixedSet,
  localEntry,
  newSubject,
  startSitting,
  subjectItems,
} from '../src/app'
import { beat, type Subject } from '../src/contracts'
import { MixedPractice } from '../src/ui/MixedPractice'
import { localDay } from '../src/ui/clock'

// Every fixture is invented. The mixed set is local practice: no teacher, no model, no
// evidence and no path movement. These tests pin the method-first flow and honest copy.

const dayOf = (at: number) => localDay(new Date(at))
const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

function question(subject: string, n: number) {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title: `Set ${n}`,
    archetype: 'fluency',
    stages: [
      {
        id: 'stage',
        label: 'Solve',
        blocks: [
          {
            kind: 'checkpoint',
            id: 'cp',
            prompt: `Work out the value of item ${n}.`,
            answerExpr: String(n),
            why: 'Because the working checks out.',
          },
        ],
      },
    ],
  })
}

function fixture(itemsPerTopic = 3): Subject {
  const topics = ['algebra', 'calculus', 'geometry', 'statistics']
  let serial = 0
  const entries = topics.flatMap((topic) =>
    Array.from({ length: itemsPerTopic }, () => {
      const n = 10 + serial++
      return { ...localEntry(question(topic, n)), topicId: topic }
    }),
  )
  const base = newSubject('mix-ui', 'Mixed practice')
  return {
    ...base,
    topics,
    threads: [{ ...base.threads[0]!, entries, current: 0 }],
  }
}

function opening(data: Subject, size = 6) {
  const built = buildMixedSet(data, { size, minTopics: 3, day: localDay(), dayOf: dayOf as (at: number) => string })
  const hidden = new Map(subjectItems(data).map((item) => [item.id, item.topic]))
  return { built, hidden }
}

function Host({
  initial,
  size,
  onEdit,
  onClose,
}: {
  initial: Subject
  size?: number
  onEdit?: (next: Subject) => void
  onClose?: () => void
}) {
  const [data, setData] = useState(initial)
  return (
    <MixedPractice
      data={data}
      size={size}
      edit={(next) => {
        setData(next)
        onEdit?.(next)
      }}
      close={onClose ?? (() => {})}
    />
  )
}

test('opens method-first with no topic label on the question and no answer field yet', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data)
  const first = built.items[0]!
  const topic = hidden.get(first.id)!
  const other = [...hidden.values()].find((candidate) => candidate !== topic)!

  render(<Host initial={data} size={6} />)

  expect(screen.getByRole('region', { name: 'Mixed practice' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Mixed practice' })).toBeVisible()
  expect(screen.getByText('Item 1 of 6')).toBeVisible()
  const article = screen.getByRole('article')
  expect(within(article).getByText(first.stem)).toBeVisible()
  expect(within(article).getByRole('heading').textContent).not.toContain(topic)
  expect(article.querySelector('[data-topic]')).toBeNull()
  expect(within(article).queryByLabelText('Final answer')).not.toBeInTheDocument()

  // The method choices are the set's methods, without marking which one fits this item.
  const choices = within(article).getByRole('group', { name: 'Choose the method' })
  const buttons = within(choices).getAllByRole('button')
  expect(buttons.map((button) => button.textContent).join(' ')).toContain(topic)
  expect(buttons.map((button) => button.textContent).join(' ')).toContain(other)
  expect(buttons.every((button) => button.getAttribute('aria-pressed') !== 'true')).toBe(true)

  await user.click(within(choices).getByRole('button', { name: new RegExp(topic) }))
  expect(screen.getByLabelText('Final answer')).toBeVisible()
})

test('a wrong method logs one record, lets the learner retry, and never advances as if chosen', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data)
  const first = built.items[0]!
  const correct = hidden.get(first.id)!
  const wrong = [...hidden.values()].find((candidate) => candidate !== correct)!
  const edits: Subject[] = []

  render(<Host initial={data} size={6} onEdit={(next) => edits.push(next)} />)

  const choices = screen.getByRole('group', { name: 'Choose the method' })
  const wrongButton = within(choices).getByRole('button', { name: new RegExp(wrong) })
  await user.click(wrongButton)

  await waitFor(() => expect(edits).toHaveLength(1))
  const saved = edits[0]!
  expect(saved.discrimination).toHaveLength(1)
  expect(saved.discrimination?.[0]).toMatchObject({
    item: first.id,
    picked: wrong,
    correct,
    topic: correct,
  })
  expect(saved.evidence ?? []).toEqual(data.evidence ?? [])
  expect(saved.topics).toEqual(data.topics)
  expect(saved.journey).toEqual(data.journey)
  expect(screen.getByText(new RegExp(`picked ${wrong}.*${correct}`, 'i'))).toBeVisible()
  // A wrong method is a retryable choice, not a locked-in method: the solve field is not open yet.
  expect(screen.getByRole('group', { name: 'Choose the method' })).toBeVisible()
  expect(screen.queryByLabelText('Final answer')).not.toBeInTheDocument()
  expect(wrongButton).toHaveFocus()

  // Picking the same wrong method again is not a duplicate confusion.
  await user.click(wrongButton)
  expect(edits).toHaveLength(1)
  expect(screen.getByText(/already logged/i)).toBeVisible()
  expect(screen.getByRole('group', { name: 'Choose the method' })).toBeVisible()

  await user.click(within(choices).getByRole('button', { name: new RegExp(correct) }))
  expect(screen.getByLabelText('Final answer')).toBeVisible()
  expect(screen.getByText(`Method chosen: ${correct}`)).toBeVisible()
  expect(edits).toHaveLength(1)
})

test('a correct method logs nothing and the local checker judges a right answer', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data)
  const first = built.items[0]!
  const correct = hidden.get(first.id)!
  const edit = vi.fn()

  render(<MixedPractice data={data} size={6} edit={edit} close={() => {}} />)
  await user.click(screen.getByRole('button', { name: new RegExp(correct) }))
  expect(edit).not.toHaveBeenCalled()

  const field = screen.getByLabelText('Final answer')
  await user.type(field, first.key)
  await user.keyboard('{Enter}')
  expect(screen.getByText(/Matches the key\.|Correct/)).toBeVisible()
  expect(edit).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('Item 2 of 6')).toBeVisible()
})

test('a wrong answer says Try again and stays editable and focused; retries count one done and one right', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data, 6)
  const edits: Subject[] = []

  render(<Host initial={data} size={6} onEdit={(next) => edits.push(next)} />)

  for (const [index, item] of built.items.entries()) {
    const topic = hidden.get(item.id)!
    await user.click(
      within(screen.getByRole('group', { name: 'Choose the method' })).getByRole('button', {
        name: new RegExp(topic),
      }),
    )
    if (index === 0) {
      const wrong = String(Number(item.key) + 1)
      const field = screen.getByLabelText('Final answer')
      await user.type(field, wrong)
      await user.keyboard('{Enter}')

      expect(screen.getByText(/Try again/i)).toBeVisible()
      const retryField = screen.getByLabelText('Final answer')
      expect(retryField).toHaveValue(wrong)
      expect(retryField).not.toBeDisabled()
      expect(retryField).toHaveFocus()
      expect(screen.getByRole('button', { name: 'Check' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Next' })).toBeVisible()
      expect(document.querySelector('.practice-fact')).toBeNull()

      // A second miss stays retryable too and still adds nothing to the counts.
      await user.clear(retryField)
      await user.type(retryField, String(Number(item.key) + 2))
      await user.keyboard('{Enter}')
      expect(screen.getByText(/Try again/i)).toBeVisible()
      expect(screen.getByLabelText('Final answer')).toHaveFocus()

      await user.clear(retryField)
      await user.type(retryField, item.key)
      await user.keyboard('{Enter}')
    } else {
      await user.type(screen.getByLabelText('Final answer'), item.key)
      await user.keyboard('{Enter}')
    }
    expect(screen.getByText(/Matches the key\.|Correct/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Next' }))
  }

  expect(screen.getByText('Done')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(/^6 done · 6 right$/)
  expect(edits).toHaveLength(0)
  expect(data.evidence ?? []).toEqual([])
})

test('Next is optional after a wrong answer and records one done without a right', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data, 6)
  const edits: Subject[] = []

  render(<Host initial={data} size={6} onEdit={(next) => edits.push(next)} />)

  for (const [index, item] of built.items.entries()) {
    const topic = hidden.get(item.id)!
    await user.click(
      within(screen.getByRole('group', { name: 'Choose the method' })).getByRole('button', {
        name: new RegExp(topic),
      }),
    )
    if (index === 0) {
      const field = screen.getByLabelText('Final answer')
      await user.type(field, String(Number(item.key) + 1))
      await user.keyboard('{Enter}')
      expect(screen.getByText(/Try again/i)).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Next' }))
    } else {
      await user.type(screen.getByLabelText('Final answer'), item.key)
      await user.keyboard('{Enter}')
      expect(screen.getByText(/Matches the key\.|Correct/)).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Next' }))
    }
  }

  expect(screen.getByText('Done')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(/^6 done · 5 right$/)
  expect(edits).toHaveLength(0)
  expect(data.evidence ?? []).toEqual([])
})

test('a wrong method retry then a right answer counts done once and with help, never unassisted right', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data, 6)
  const edits: Subject[] = []

  render(<Host initial={data} size={6} onEdit={(next) => edits.push(next)} />)

  for (const [index, item] of built.items.entries()) {
    const topic = hidden.get(item.id)!
    const choices = screen.getByRole('group', { name: 'Choose the method' })
    if (index === 0) {
      const wrong = [...hidden.values()].find((candidate) => candidate !== topic)!
      await user.click(within(choices).getByRole('button', { name: new RegExp(wrong) }))
      expect(screen.getByText(new RegExp(`picked ${wrong}.*${topic}`, 'i'))).toBeVisible()
      await user.click(within(choices).getByRole('button', { name: new RegExp(wrong) }))
      expect(edits).toHaveLength(1)
    }
    await user.click(within(choices).getByRole('button', { name: new RegExp(topic) }))
    await user.type(screen.getByLabelText('Final answer'), item.key)
    await user.keyboard('{Enter}')
    if (index === 0) expect(screen.getByText(/Correct, with help shown/i)).toBeVisible()
    else expect(screen.getByText(/Matches the key\.|Correct/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Next' }))
  }

  expect(screen.getByText('Done')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    /^6 done · 5 right · 1 with help · 1 method mix-up logged$/,
  )
  expect(edits).toHaveLength(1)
  expect(edits[0]!.discrimination).toHaveLength(1)
  expect(edits[0]!.evidence ?? []).toEqual(data.evidence ?? [])
})

test('Show answer is honest help: it reveals the key and never counts as right or mastery', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data)
  const first = built.items[0]!
  const correct = hidden.get(first.id)!
  const edit = vi.fn()

  render(<MixedPractice data={data} size={6} edit={edit} close={() => {}} />)
  await user.click(screen.getByRole('button', { name: new RegExp(correct) }))
  await user.click(screen.getByRole('button', { name: 'Show answer' }))

  expect(screen.getByText(first.key)).toBeVisible()
  expect(screen.getByText(/shown.*help/i)).toBeVisible()
  expect(screen.queryByText(/Matches the key\.|Correct/)).not.toBeInTheDocument()
  expect(edit).not.toHaveBeenCalled()
})

test('an answer the local checker cannot judge says so and waits for the learner to mark it', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data)
  const first = built.items[0]!
  const correct = hidden.get(first.id)!
  const edit = vi.fn()

  render(<MixedPractice data={data} size={6} edit={edit} close={() => {}} />)
  await user.click(screen.getByRole('button', { name: new RegExp(correct) }))
  await user.type(screen.getByLabelText('Final answer'), 'not maths')
  await user.keyboard('{Enter}')

  expect(screen.getByText(/can’t check/i)).toBeVisible()
  expect(screen.getByText(first.key)).toBeVisible()
  expect(screen.getByRole('button', { name: 'I had it' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'I didn’t' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'I didn’t' }))
  expect(screen.getByText(/Marked as not this time/i)).toBeVisible()
  expect(screen.queryByText(/Matches the key\.|Correct/)).not.toBeInTheDocument()
  expect(edit).not.toHaveBeenCalled()
})

test('an insufficient pool or a sitting shows the plain reason and a Close action, with no questions', async () => {
  const user = userEvent.setup()
  const small = fixture(1)
  const close = vi.fn()
  const { unmount } = render(<MixedPractice data={small} size={6} edit={vi.fn()} close={close} />)
  expect(screen.getByRole('status')).toHaveTextContent(/Not enough items/i)
  expect(screen.queryByRole('group', { name: 'Choose the method' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Final answer')).not.toBeInTheDocument()
  await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
  expect(close).toHaveBeenCalled()
  unmount()

  const sitting = startSitting(
    { ...fixture(), contract: { exam: { date: '2026-12-20' } } },
    { now: 1, day: '2026-12-15', id: () => 'sit-1' },
    { itemIds: [subjectItems(fixture())[0]!.id] },
  )
  render(<MixedPractice data={sitting.data} size={6} edit={vi.fn()} close={() => {}} />)
  expect(screen.getByRole('status')).toHaveTextContent(/off during a sitting/i)
  expect(screen.queryByLabelText('Final answer')).not.toBeInTheDocument()
})

test('a finished set closes on an honest local summary and never writes evidence', async () => {
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data, 6)
  const edits: Subject[] = []
  const close = vi.fn()

  render(<Host initial={data} size={6} onEdit={(next) => edits.push(next)} onClose={close} />)

  for (const [index, item] of built.items.entries()) {
    expect(screen.getByText(`Item ${index + 1} of 6`)).toBeVisible()
    const topic = hidden.get(item.id)!
    await user.click(
      within(screen.getByRole('group', { name: 'Choose the method' })).getByRole('button', {
        name: new RegExp(topic),
      }),
    )
    await user.type(screen.getByLabelText('Final answer'), item.key)
    await user.keyboard('{Enter}')
    expect(screen.getByText(/Matches the key\.|Correct/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Next' }))
  }

  expect(screen.getByText('Done')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(/6 done · 6 right/i)
  expect(screen.getByText(/nothing here changes your mastery/i)).toBeVisible()
  expect(edits).toHaveLength(0)
  expect(data.evidence ?? []).toEqual([])
  await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
  expect(close).toHaveBeenCalled()
})

test('a sitting refusal from recordConfusion is shown and not counted as logged', async () => {
  // BuildMixedSet refuses during a sitting, so prove the refusal copy stays honest when the
  // subject changes underneath an already-open set.
  const user = userEvent.setup()
  const data = fixture()
  const { built, hidden } = opening(data)
  const first = built.items[0]!
  const correct = hidden.get(first.id)!
  const wrong = [...hidden.values()].find((candidate) => candidate !== correct)!
  const sitting = {
    ...data,
    contract: { exam: { date: '2026-12-20' } },
  }
  const started = startSitting(
    sitting,
    { now: 1, day: '2026-12-15', id: () => 'sit-1' },
    { itemIds: [first.id] },
  ).data
  const edit = vi.fn()

  const view = render(<MixedPractice data={data} size={6} edit={edit} close={() => {}} />)
  view.rerender(<MixedPractice data={started} size={6} edit={edit} close={() => {}} />)
  await user.click(screen.getByRole('button', { name: new RegExp(wrong) }))
  expect(screen.getByText(/sitting/i)).toBeVisible()
  expect(edit).not.toHaveBeenCalled()
})
