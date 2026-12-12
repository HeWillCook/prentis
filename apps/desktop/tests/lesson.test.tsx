import { expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createLesson, preview, reduceLesson, runTurn, reasons, type LessonState } from '../src/app'
import { demoTeacher, fakeTeacher } from '../src/adapters'
import type { TeacherPort, Turn } from '../src/contracts'
import { Thread } from '../src/ui'

function draft(reason: string, marker: number | null = null) {
  const state = reduceLesson(createLesson(), { type: 'predict', marker })
  return reduceLesson(state, { type: 'choose', value: reason })
}

async function deliver(state: LessonState, port = demoTeacher(0)) {
  const turn = state.pending!.turn
  for await (const event of runTurn(port, turn, new AbortController().signal)) {
    state = reduceLesson(state, { type: 'event', turn, event })
  }
  return state
}

function submit(state: LessonState) {
  return reduceLesson(state, { type: 'send', checkpoint: preview(state) })
}

test('same prediction, different reasoning', async () => {
  const confused = await deliver(submit(draft(reasons.timing)))
  const sound = await deliver(submit(draft(reasons.registration)))
  const contradictory = await deliver(submit(draft(reasons.item)))
  expect(confused.next).toBe('inspect-wait-list')
  expect(sound.next).toBe('construct-counterexample')
  expect(contradictory.next).toBe('clarify')
  expect(contradictory.submissions[0]?.correct).toBe(true)
  expect(contradictory.submissions[0]?.assessment?.finding).toBe('clarify')
  expect((await deliver(submit(draft(reasons.item, 3)))).next).toBe('inspect-wait-list')
})

test('no evidence from questions or hints; preserve the draft and count assistance', async () => {
  const start = draft(reasons.registration)
  const asked = await deliver(reduceLesson(start, { type: 'ask', text: 'What is a wait list?' }))
  expect(asked.submissions).toEqual([])
  expect(asked.trace).toEqual(start.trace)
  expect(asked.response).toEqual(start.response)
  const hinted = await deliver(reduceLesson(asked, { type: 'send', checkpoint: preview(asked, 'hint') }))
  expect(hinted.submissions).toEqual([])
  expect(preview(hinted).hintsUsed).toBeGreaterThan(0)
  expect(submit(hinted).submissions[0]?.checkpoint.hintsUsed).toBeGreaterThan(0)
})

test('late edit after switch or local revision cannot overwrite drafts', async () => {
  const original = submit(draft(reasons.registration))
  const turn = original.pending!.turn
  const changed = reduceLesson(original, { type: 'explain', text: 'New draft' })
  const switched = reduceLesson(original, { type: 'switch', threadId: 'questions' })
  for (const state of [changed, switched]) {
    const before = structuredClone(state)
    for await (const event of runTurn(demoTeacher(0), turn, new AbortController().signal)) {
      expect(reduceLesson(state, { type: 'event', turn, event })).toEqual(before)
    }
  }
  expect(reduceLesson(changed, { type: 'send', checkpoint: turn.checkpoint! })).toBe(changed)
})

test('manual retry keeps the attempt; partial or duplicated assessments cannot overwrite work', async () => {
  const sent = submit(draft(reasons.registration))
  const failed = await deliver(sent, fakeTeacher(() => ({ text: 'broken', action: { type: 'assess' } })))
  expect(failed.error).toBeTruthy()
  expect(failed.submissions[0]?.assessment).toBeUndefined()
  const retried = await deliver(reduceLesson(failed, { type: 'retry' }))
  expect(retried.submissions).toHaveLength(1)
  expect(retried.submissions[0]?.assessment?.attemptId).toBe(sent.pending?.turn.checkpoint?.attemptId)
  expect(reduceLesson(retried, { type: 'event', turn: sent.pending!.turn, event: { type: 'done' } })).toBe(retried)
})

test('approved follow-ups stop at three and failures stop immediately', async () => {
  const turn: Turn = { requestId: 'test', subjectId: 'os', threadId: 'questions', text: '?' }
  const stream = vi.fn(async function* () { yield { type: 'done' as const } })
  const events = []
  for await (const event of runTurn({ stream }, turn, new AbortController().signal, () => turn)) events.push(event)
  expect(stream).toHaveBeenCalledTimes(3)
  expect(events.filter(event => event.type === 'done')).toHaveLength(1)
  const failure = vi.fn(async function* () { yield { type: 'failure' as const, message: 'Stopped' } })
  for await (const event of runTurn({ stream: failure }, turn, new AbortController().signal, () => turn)) events.push(event)
  expect(failure).toHaveBeenCalledTimes(1)
})

test('only the selected explanation is shared, without losing a free-text draft', async () => {
  const written = reduceLesson(draft(reasons.other), { type: 'explain', text: 'Private draft' })
  const chosen = reduceLesson(written, { type: 'choose', value: reasons.registration })
  expect(JSON.stringify(submit(chosen).pending?.turn)).not.toContain('Private draft')
  expect((await deliver(submit(chosen))).next).toBe('construct-counterexample')
  expect(preview(reduceLesson(chosen, { type: 'choose', value: reasons.other })).response.explanation).toBe('Private draft')
})

test('unsupported tools leave a question in conversation, without changing the trace', async () => {
  const asked = reduceLesson(createLesson(), { type: 'ask', text: 'Draw this?' })
  const result = await deliver(asked, fakeTeacher(({ requestId }) => ({ text: 'Here is a drawing.',
    action: { version: 1, requestId, type: 'open', tool: 'drawing' } })))
  expect(result.messages.wake.at(-1)?.text).toMatch(/ask.*text/i)
  expect(result.trace).toEqual(asked.trace)
  expect(result.submissions).toEqual([])
})

test('a help preview pauses replay and preserves the draft after reveal', async () => {
  const user = userEvent.setup()
  render(<Thread teacher={demoTeacher(0)} />)
  const button = (name: string) => screen.getByRole('button', { name })
  await user.click(button('Stays asleep'))
  await user.click(button('Replay'))
  await user.click(button('Hint'))
  expect(button('Replay')).toBeDisabled()
  expect(button('Next step')).toBeDisabled()
  expect(button('Explore freely')).toBeDisabled()
  await user.keyboard('{Escape}')
  expect(button('Hint')).toHaveFocus()
  await user.click(button('Show answer'))
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/The worker stays asleep/)).toBeVisible()
  expect(button('Stays asleep')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText(/Previous answers/)).not.toBeInTheDocument()
})

test('a wrong prediction leads to a repair without losing the original answer', async () => {
  const user = userEvent.setup()
  render(<Thread teacher={demoTeacher(0)} />)
  expect(screen.getByText('One item. One signal.')).toBeVisible()
  expect(screen.queryByText(/milestones/)).not.toBeInTheDocument()
  const button = (name: string) => screen.getByRole('button', { name })
  await user.selectOptions(screen.getByLabelText('Wakes at step'), '3')
  await user.selectOptions(screen.getByLabelText('My reasoning'), reasons.item)
  await user.click(button('Review answer'))
  await user.keyboard('{Escape}')
  expect(button('Review answer')).toHaveFocus()
  await user.keyboard('{Enter}{Enter}')
  expect(await screen.findByText(/wait list was empty/)).toBeVisible()
  expect(within(screen.getByRole('log')).getByText(/Prediction did not match/)).toBeVisible()
  await user.click(button('Move Join wait list earlier'))
  for (let step = 0; step < 5; step++) await user.click(button('Next step'))
  expect(screen.getByText(/The signal reached the worker/)).toBeVisible()
  await user.click(button('Back to prediction'))
  expect(screen.getByLabelText('Wakes at step')).toHaveValue('3')
  expect(screen.getByText('Previous answers (1)')).toBeVisible()
})

test('100 local actions and a preview send nothing; confirmation sends once', async () => {
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  const user = userEvent.setup()
  render(<Thread teacher={teacher} />)
  for (let index = 0; index < 50; index++) {
    await user.click(screen.getByRole('button', { name: 'Previous step' }))
    await user.click(screen.getByRole('button', { name: 'Next step' }))
  }
  await user.click(screen.getByRole('button', { name: 'Stays asleep' }))
  await user.selectOptions(screen.getByLabelText('My reasoning'), reasons.registration)
  await user.click(screen.getByRole('button', { name: 'Review answer' }))
  expect(stream).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/construct a failing order/i)).toBeVisible()
  expect(stream).toHaveBeenCalledTimes(1)
}, 15000)

test('keyboard help, cancel, retry and switching preserve the exact step', async () => {
  const user = userEvent.setup()
  const teacher: TeacherPort = demoTeacher(80)
  render(<Thread teacher={teacher} />)
  await user.click(screen.getByRole('button', { name: 'Previous step' }))
  const input = screen.getByRole('textbox', { name: 'Ask a question' })
  await user.type(input, 'What is a wait list?{Enter}')
  await user.click(screen.getByRole('button', { name: 'Stop' }))
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText(/list of workers/i)).toBeVisible()
  const nav = within(screen.getByRole('navigation'))
  await user.click(nav.getByText('Questions'))
  expect(screen.queryByRole('region', { name: 'Workbench' })).not.toBeInTheDocument()
  await user.click(nav.getByText('Missed wake-ups'))
  expect(screen.getByText('Step 1 of 5')).toBeVisible()
})
