import { expect, test, vi } from 'vitest'
import type { Turn } from '../contracts'
import { fakeTeacher } from './index'

const turn: Turn = { requestId: 'request-1', subjectId: 'os', threadId: 'wake', text: 'What is a wait list?' }
const reply = () => ({ text: 'Workers waiting for a signal.', action: { type: 'change' } })
async function collect(stream: AsyncIterable<unknown>) {
  const events = []
  for await (const event of stream) events.push(event)
  return events
}

test('cancel stops delivery', async () => {
  const controller = new AbortController()
  const events = fakeTeacher(vi.fn(reply)).stream(turn, controller.signal)[Symbol.asyncIterator]()
  expect((await events.next()).value.type).toBe('text')
  controller.abort()
  expect((await events.next()).done).toBe(true)
})

test('partial text then one complete action, or terminal failure', async () => {
  const signal = new AbortController().signal
  expect(await collect(fakeTeacher(reply).stream(turn, signal))).toMatchObject([
    { type: 'text' }, { type: 'text' }, { type: 'action', data: reply().action }, { type: 'done' },
  ])
  const broken = fakeTeacher(() => { throw new Error('private') })
  expect(await collect(broken.stream(turn, signal))).toEqual([{ type: 'failure', message: 'Demo interrupted. Try again.' }])
})
