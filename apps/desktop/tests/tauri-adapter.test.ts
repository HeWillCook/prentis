import { beforeEach, expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import { sittingRun, subject, type Subject } from '../src/contracts'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  Channel: class {
    onmessage?: (value: unknown) => void
  },
}))

import { studioPort } from '../src/adapters/tauri'

const validSitting = sittingRun.parse({
  id: 'sit-valid',
  startedAt: 10,
  day: '2026-12-15',
  status: 'incomplete',
  endedAt: 20,
  timing: { mode: 'untimed' },
  clockVisible: false,
  itemIds: ['item-1'],
})

function base(id = 's1'): Subject {
  return newSubject(id, 'Physics')
}

beforeEach(() => invoke.mockReset())

test('load quarantines a corrupt sitting and an unrelated save preserves it until a new valid sitting lands', async () => {
  const data = base('s-quarantine')
  const futureSitting = { version: 99, status: 'active', items: ['future'] }
  const raw = { ...data, sitting: futureSitting }

  invoke.mockResolvedValueOnce({ data: raw, revision: 4 })
  const loaded = await studioPort.load('s-quarantine')
  expect(loaded.data.id).toBe('s-quarantine')
  expect(loaded.data.sitting).toBeUndefined()
  expect(subject.safeParse(loaded.data).success).toBe(true)

  invoke.mockResolvedValueOnce({ revision: 5, warning: null })
  await expect(studioPort.save({ ...loaded.data, name: 'Renamed' }, 4)).resolves.toBe(5)
  expect(invoke).toHaveBeenLastCalledWith('save_subject', {
    revision: 4,
    data: expect.objectContaining({ id: 's-quarantine', name: 'Renamed', sitting: futureSitting }),
  })

  invoke.mockResolvedValueOnce({ revision: 6, warning: null })
  await studioPort.save({ ...loaded.data, sitting: validSitting }, 5)
  expect(invoke).toHaveBeenLastCalledWith('save_subject', {
    revision: 5,
    data: expect.objectContaining({ id: 's-quarantine', sitting: validSitting }),
  })

  invoke.mockResolvedValueOnce({ revision: 7, warning: null })
  await studioPort.save({ ...loaded.data, name: 'Again' }, 6)
  const afterNewSitting = invoke.mock.calls.at(-1)![1] as { data: Record<string, unknown> }
  expect(afterNewSitting.data.sitting).toBeUndefined()
})

test('a failed save keeps a quarantined sitting for the next successful save', async () => {
  const data = base('s-failed-save')
  const futureSitting = { version: 99, status: 'active', items: ['future'] }
  invoke.mockResolvedValueOnce({ data: { ...data, sitting: futureSitting }, revision: 2 })
  const loaded = await studioPort.load('s-failed-save')

  invoke.mockRejectedValueOnce(new Error('disk full'))
  await expect(studioPort.save({ ...loaded.data, name: 'Lost rename' }, 2)).rejects.toThrow('disk full')

  invoke.mockResolvedValueOnce({ revision: 3, warning: null })
  await studioPort.save({ ...loaded.data, name: 'Renamed' }, 2)
  const retried = invoke.mock.calls.at(-1)![1] as { data: Record<string, unknown> }
  expect(retried.data.name).toBe('Renamed')
  expect(retried.data.sitting).toEqual(futureSitting)
})

test('opening a subject folder tolerates and preserves a corrupt sitting', async () => {
  const data = base('s-folder-open')
  const futureSitting = { version: 99, status: 'active', items: ['future'] }
  const raw = { ...data, sitting: futureSitting }
  invoke.mockResolvedValueOnce(raw)
  invoke.mockResolvedValueOnce({ data: raw, revision: 2 })
  const opened = await studioPort.folder!.open!()
  expect(opened?.data.id).toBe('s-folder-open')
  expect(opened?.data.sitting).toBeUndefined()
  expect(opened?.revision).toBe(2)

  invoke.mockResolvedValueOnce({ revision: 3, warning: null })
  await studioPort.save({ ...opened!.data, name: 'Renamed' }, 2)
  const saved = invoke.mock.calls.at(-1)![1] as { data: Record<string, unknown> }
  expect(saved.data.sitting).toEqual(futureSitting)
})

test('organizing uploads tolerates and preserves a corrupt sitting', async () => {
  const data = base('s-organize')
  const futureSitting = { version: 99, status: 'active', items: ['future'] }
  invoke.mockResolvedValueOnce({ data: { ...data, sitting: futureSitting }, revision: 5 })
  const organized = await studioPort.folder!.organize!('s-organize', 4, [])
  expect(organized.data.id).toBe('s-organize')
  expect(organized.data.sitting).toBeUndefined()
  expect(organized.revision).toBe(5)

  invoke.mockResolvedValueOnce({ revision: 6, warning: null })
  await studioPort.save({ ...organized.data, name: 'After filing' }, 5)
  const saved = invoke.mock.calls.at(-1)![1] as { data: Record<string, unknown> }
  expect(saved.data.sitting).toEqual(futureSitting)
})

test('a clean load clears an earlier quarantine', async () => {
  const data = base('s-clean')
  invoke.mockResolvedValueOnce({ data: { ...data, sitting: { corrupt: true } }, revision: 1 })
  await studioPort.load('s-clean')
  invoke.mockResolvedValueOnce({ data, revision: 2 })
  await studioPort.load('s-clean')
  invoke.mockResolvedValueOnce({ revision: 3, warning: null })
  await studioPort.save({ ...data, name: 'Clean save' }, 2)
  const call = invoke.mock.calls.at(-1)![1] as { data: Record<string, unknown> }
  expect(call.data.sitting).toBeUndefined()
})

test('save stays strict and refuses an impossible exam date instead of writing it', async () => {
  const data = base('s-strict')
  await expect(
    studioPort.save({ ...data, contract: { exam: { date: '2026-02-30' } } }, 1),
  ).rejects.toThrow()
  expect(invoke).not.toHaveBeenCalled()
})
