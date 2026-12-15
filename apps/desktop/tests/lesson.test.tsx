import { expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createLesson, preview, reduceLesson, runTurn, reasons, type LessonState } from '../src/app'
import { demoTeacher, fakeTeacher } from '../src/adapters'
import type { TeacherPort, Turn } from '../src/contracts'
import { Thread } from '../src/ui/Thread'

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

// A teacher that answers only when the test releases it, so no test depends on timers.
function gated(inner: TeacherPort = demoTeacher(0)) {
  let open = false
  const waiting: (() => void)[] = []
  const finished: Promise<void>[] = []
  const port: TeacherPort = {
    async *stream(turn, signal) {
      let done!: () => void
      finished.push(new Promise<void>((resolve) => (done = resolve)))
      try {
        if (!open)
          await new Promise<void>((resolve) => {
            waiting.push(resolve)
            signal.addEventListener('abort', () => resolve())
          })
        if (signal.aborted) return
        yield* inner.stream(turn, signal)
      } finally {
        done()
      }
    },
  }
  return {
    port,
    release() {
      open = true
      waiting.splice(0).forEach((resolve) => resolve())
    },
    settled: () => Promise.all(finished),
    calls: () => finished.length,
  }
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
    let seen = 0
    for await (const event of runTurn(demoTeacher(0), turn, new AbortController().signal)) {
      seen++
      expect(reduceLesson(state, { type: 'event', turn, event })).toEqual(before)
    }
    expect(seen).toBeGreaterThan(0)
  }
  expect(reduceLesson(changed, { type: 'send', checkpoint: turn.checkpoint! })).toBe(changed)
})

test('an event from a cancelled request is ignored once a newer request is pending', async () => {
  const first = submit(draft(reasons.registration))
  const oldTurn = first.pending!.turn
  const second = reduceLesson(reduceLesson(first, { type: 'cancel' }), { type: 'ask', text: 'Why?' })
  expect(second.pending?.turn.requestId).not.toBe(oldTurn.requestId)
  let seen = 0
  for await (const event of runTurn(demoTeacher(0), oldTurn, new AbortController().signal)) {
    seen++
    expect(reduceLesson(second, { type: 'event', turn: oldTurn, event })).toBe(second)
  }
  expect(seen).toBeGreaterThan(0)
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
  for (let visit = 0; visit < 2; visit++) {
    await user.click(button('Reorder and replay'))
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Move /)
  }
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
    fireEvent.click(screen.getByRole('button', { name: 'Previous step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
  }
  await user.click(screen.getByRole('button', { name: 'Stays asleep' }))
  await user.selectOptions(screen.getByLabelText('My reasoning'), reasons.registration)
  await user.click(screen.getByRole('button', { name: 'Review answer' }))
  expect(stream).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/construct a failing order/i)).toBeVisible()
  expect(stream).toHaveBeenCalledTimes(1)
}, 30000)

test('keyboard help, cancel, retry and switching preserve the exact step', async () => {
  const user = userEvent.setup()
  const gate = gated()
  render(<Thread teacher={gate.port} />)
  await user.click(screen.getByRole('button', { name: 'Previous step' }))
  const input = screen.getByRole('textbox', { name: 'Ask a question' })
  await user.type(input, 'What is a wait list?{Enter}')
  await user.click(screen.getByRole('button', { name: 'Stop' }))
  gate.release()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText(/list of workers/i)).toBeVisible()
  const nav = within(screen.getByRole('navigation'))
  await user.click(nav.getByText('Questions'))
  expect(screen.queryByRole('region', { name: 'Workbench' })).not.toBeInTheDocument()
  await user.click(nav.getByText('Missed wake-ups'))
  expect(screen.getByText('Step 1 of 5')).toBeVisible()
})

test('Enter sends once, Shift+Enter inserts a line, composition Enter does nothing', async () => {
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  const user = userEvent.setup()
  render(<Thread teacher={teacher} />)
  const input = screen.getByLabelText('Ask a question')
  await user.type(input, 'First{Shift>}{Enter}{/Shift}second')
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  expect(input).toHaveValue('First\nsecond')
  expect(stream).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  expect(stream).toHaveBeenCalledTimes(1)
  expect(input).toHaveValue('')
  expect(input).toHaveFocus()
})

test('Questions keeps an independent draft, and a suggestion leaves typed text alone', async () => {
  const user = userEvent.setup()
  render(<Thread teacher={demoTeacher(0)} />)
  const input = () => screen.getByLabelText('Ask a question')
  await user.type(input(), 'Original')
  await user.click(screen.getByText('What is a wait list?'))
  await screen.findByText(/list of workers/i)
  await user.click(screen.getByText('Questions'))
  await user.type(input(), 'Separate')
  await user.click(screen.getByRole('button', { name: 'Missed wake-ups' }))
  expect(input()).toHaveValue('Original')
  await user.click(screen.getByText('Questions'))
  expect(input()).toHaveValue('Separate')
})

const control = (name: string | RegExp) => screen.getByRole('button', { name })

test('a reference focuses a value without selecting a prediction', async () => {
  const user = userEvent.setup()
  render(<Thread teacher={demoTeacher(0)} />)
  await user.click(control('What is a wait list?'))
  const link = await screen.findByRole('button', { name: 'B · Wait list — Inspect wait list' })
  await user.click(control('Hide workbench'))
  await user.click(link)
  expect(control(/^B · Wait list, Empty/)).toHaveFocus()
  expect(screen.getByLabelText('Wakes at step')).toHaveValue('')
  expect(screen.getByText('Step 2 of 5')).toBeVisible()
  expect(screen.queryByText(/Previous answers/)).toBeNull()
})

test('only the displayed label and question leave the composer', async () => {
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  const user = userEvent.setup()
  render(<Thread teacher={teacher} />)
  await user.click(control(/Mark step 3/))
  await user.selectOptions(screen.getByLabelText('My reasoning'), reasons.other)
  await user.type(screen.getByLabelText('Explain your thinking'), 'Private')
  const wait = control(/^B · Wait list,/)
  await user.click(wait)
  expect(screen.getByText('Wait list ·')).toBeVisible()
  const input = screen.getByLabelText('Ask a question')
  expect(input).toHaveAccessibleDescription('Wait list ·')
  await user.type(input, 'Who can join?')
  await user.click(control('Remove reference'))
  expect(input).toHaveFocus()
  expect(input).not.toHaveAccessibleDescription()
  await user.click(wait)
  await user.click(control('Send question'))
  await screen.findByText(/list of workers/i)
  expect(stream).toHaveBeenCalledTimes(1)
  const turn = stream.mock.calls[0]![0]
  expect(turn.text).toBe('Wait list · Who can join?')
  expect(turn.checkpoint).toBeUndefined()
  expect(JSON.stringify(turn)).not.toContain('Private')
  expect(screen.getByLabelText('Explain your thinking')).toHaveValue('Private')
  expect(screen.getByLabelText('Wakes at step')).toHaveValue('3')
  expect(screen.getByText('Step 2 of 5')).toBeVisible()
  expect(screen.queryByText(/Previous answers/)).toBeNull()
  expect(control(/Inspect wait list/)).toBeVisible()
  await user.click(control('Hint'))
  expect(screen.getByText(/0 hints/)).toBeVisible()
})

test('pins expire with a revision or thread switch and overflow keeps the full draft', async () => {
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  render(<Thread teacher={teacher} />)
  const input = screen.getByLabelText('Ask a question')
  const wait = control(/^B · Wait list,/)
  const divider = screen.getByRole('separator')
  for (let i = 0; i < 34; i++) {
    fireEvent.click(wait)
    fireEvent.keyDown(divider, { key: i % 2 ? 'ArrowRight' : 'ArrowLeft' })
    fireEvent.click(screen.getByLabelText('Remove reference'))
  }
  const text = 'x'.repeat(1001 - 'Wait list · '.length)
  fireEvent.change(input, { target: { value: text } })
  fireEvent.click(wait)
  expect(screen.getByRole('alert')).toHaveTextContent(/1,000/)
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(input).toHaveValue(text)
  fireEvent.click(control('Previous step'))
  expect(screen.queryByLabelText('Remove reference')).toBeNull()
  fireEvent.click(wait)
  fireEvent.click(control('Questions'))
  fireEvent.click(control('Missed wake-ups'))
  expect(screen.queryByLabelText('Remove reference')).toBeNull()
  expect(input).toHaveValue(text)
  expect(stream).not.toHaveBeenCalled()
})

test('a help preview never submits an unfinished question', async () => {
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  const user = userEvent.setup()
  render(<Thread teacher={teacher} />)
  await user.type(screen.getByLabelText('Ask a question'), 'Unsent')
  await user.click(control('Hint'))
  expect(stream).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Ask a question')).toHaveValue('Unsent')
})

test('redraw is local and text follows the same repaired trace', async () => {
  const teacher = demoTeacher(0)
  const stream = vi.spyOn(teacher, 'stream')
  const user = userEvent.setup()
  render(<Thread teacher={teacher} />)
  await user.click(control(/^B · Wait list,/))
  await user.click(control('Redraw'))
  expect(screen.getByLabelText('Wakes at step')).toHaveValue('')
  expect(screen.getByText('Step 2 of 5')).toBeVisible()
  expect(control('Next step')).toBeDisabled()
  expect(stream).not.toHaveBeenCalled()
  await user.click(control(/Mark step 3/))
  await user.selectOptions(screen.getByLabelText('My reasoning'), reasons.item)
  await user.click(control('Review answer'))
  await user.click(control('Send answer'))
  await screen.findByText(/wait list was empty/)
  await user.click(control('Move Join wait list earlier'))
  for (let i = 0; i < 4; i++) await user.click(control('Next step'))
  expect(control('C · Signal, Delivered')).toBeVisible()
  await user.click(control('Text'))
  expect(control('C · Signal, Delivered')).toBeVisible()
  expect(control('D · Worker, Notified')).toBeVisible()
  expect(stream).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Previous answers (1)')).toBeVisible()
})

test('a late question reply cannot attach a reference to another conversation', async () => {
  const user = userEvent.setup()
  const gate = gated()
  render(<Thread teacher={gate.port} />)
  const input = screen.getByLabelText('Ask a question')
  await user.type(input, 'Keep here')
  await user.click(control('What is a wait list?'))
  await user.click(control('Questions'))
  await user.type(input, 'Keep separate')
  gate.release()
  await act(async () => {
    await gate.settled()
  })
  expect(gate.calls()).toBeGreaterThan(0)
  expect(screen.queryByText(/list of workers/i)).toBeNull()
  expect(input).toHaveValue('Keep separate')
  await user.click(control('Missed wake-ups'))
  expect(input).toHaveValue('Keep here')
  expect(screen.queryByLabelText(/Inspect wait list/)).toBeNull()
})

test('the drawing and its playback share one accessible toolbar before event editing', () => {
  render(<Thread teacher={demoTeacher(0)} />)
  const bar = screen.getByRole('group', { name: 'Drawing controls' })
  expect(within(bar).getByRole('button', { name: 'Replay' })).toBeVisible()
  expect(within(bar).getByRole('button', { name: 'Redraw' })).toBeVisible()
  expect(bar.compareDocumentPosition(control(/Mark step 1/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('a narrow workspace waits to draw until opened and returns to the composer after picking', async () => {
  const user = userEvent.setup()
  let measure!: ResizeObserverCallback
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { measure = callback }
    observe() {}
    disconnect() {}
  })
  try {
    render(<Thread teacher={demoTeacher(0)} />)
    expect(screen.queryByRole('img', { name: /Step 2/ })).toBeNull()
    act(() => measure([{ contentRect: { width: 520 } } as ResizeObserverEntry], {} as ResizeObserver))
    fireEvent.click(control('Open drawing'))
    expect(control('Back to chat')).toHaveFocus()
    expect(screen.queryByLabelText('Ask a question')?.closest('section')).not.toBeVisible()
    await user.click(control('B · Wait list, Empty'))
    expect(screen.getByLabelText('Ask a question')).toHaveFocus()
    expect(screen.getByLabelText('Remove reference')).toBeVisible()
  } finally {
    vi.unstubAllGlobals()
  }
})
