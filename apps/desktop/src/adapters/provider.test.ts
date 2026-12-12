import { expect, test, vi } from 'vitest'
import type { Turn } from '../contracts'
import { fakeTeacher, guardedTeacher } from './index'

const turn: Turn = { requestId: 'request-1', subjectId: 'os', threadId: 'wake', text: 'What is a wait list?' }
const reply = () => ({ text: 'Workers waiting for a signal.', action: { type: 'change' } })
async function collect(stream: AsyncIterable<unknown>) {
  const events = []
  for await (const event of stream) events.push(event)
  return events
}

test('decline and cancel stop delivery', async () => {
  const answer = vi.fn(reply)
  const controller = new AbortController()
  const denied = guardedTeacher(() => 'declined', fakeTeacher(answer))
  expect(await collect(denied.stream(turn, controller.signal))).toMatchObject([{ type: 'failure' }])
  expect(answer).not.toHaveBeenCalled()
  const events = fakeTeacher(answer).stream(turn, controller.signal)[Symbol.asyncIterator]()
  expect((await events.next()).value.type).toBe('text')
  controller.abort()
  expect((await events.next()).done).toBe(true)
})

test.each(['missing', 'incompatible', 'signed-out', 'api-key', 'unknown', 'unverified'] as const)('%s fails closed with recovery', async status => {
  const send = vi.fn(reply)
  const port = guardedTeacher(() => status, fakeTeacher(send))
  expect(await collect(port.stream(turn, new AbortController().signal))).toMatchObject([{ type: 'failure', message: expect.stringMatching(/demo/i) }])
  expect(send).not.toHaveBeenCalled()
})

test('revocation preserves local work and never falls back', async () => {
  const before = structuredClone(turn)
  let revoked = false
  const answer = vi.fn(reply)
  const port = guardedTeacher(() => revoked ? 'signed-out' : 'ready', fakeTeacher(answer))
  const events = port.stream(turn, new AbortController().signal)[Symbol.asyncIterator]()
  await events.next()
  revoked = true
  expect((await events.next()).value.type).toBe('failure')
  expect((await events.next()).done).toBe(true)
  expect(answer).toHaveBeenCalledTimes(1)
  expect(turn).toEqual(before)
})

test('partial text then one complete action, or terminal failure', async () => {
  const signal = new AbortController().signal
  expect(await collect(fakeTeacher(reply).stream(turn, signal))).toMatchObject([
    { type: 'text' }, { type: 'text' }, { type: 'action', data: reply().action }, { type: 'done' },
  ])
  const broken = fakeTeacher(() => { throw new Error('private') })
  expect(await collect(broken.stream(turn, signal))).toEqual([{ type: 'failure', message: 'Demo interrupted. Try again.' }])
})
