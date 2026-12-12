import { expect, test } from 'vitest'
import { checkpointSchema, teacherCommand } from '../contracts'
import { apply } from './apply'

const scope = { requestId: 'turn', activityId: 'trace', competencyId: 'wake' }
const open = { ...scope, version: 1, type: 'open', tool: 'stepper', config: {
  order: ['read', 'set', 'signal', 'register', 'wait'], buffered: false, goal: 'predict',
}, checkpoints: [2] }
const command = { version: 1, requestId: 'turn', type: 'change', activityId: 'trace', baseRevision: 1, operations: [{ type: 'buffer', enabled: true }] }

test('only complete bounded commands within the current scope change a revision', () => {
  const initial = { ...scope, revision: 0 }
  const before = apply(initial, open).state
  expect(before.revision).toBe(1)
  expect(apply(before, command).state.revision).toBe(2)
  for (const invalid of [{ tool: 'script' }, { extra: true }, { activityId: 'other' }, { requestId: 'late' }, { baseRevision: 0 }, { operations: [{ type: 'exec' }] }, { operations: Array(10).fill(command.operations[0]) }]) {
    const rejected = apply(before, { ...command, ...invalid })
    expect(rejected.ok).toBe(false)
    expect(rejected.state).toBe(before)
  }
  expect(apply(initial, { ...open, tool: 'script' }).ok).toBe(false)
  expect(apply(initial, { ...open, config: { ...open.config, goal: 'break', buffered: true } }).ok).toBe(false)
  expect(apply(before, open).ok).toBe(false)
  expect(teacherCommand.safeParse({ ...command, version: 2 }).success).toBe(false)
  expect(checkpointSchema.safeParse(command).success).toBe(false)
})
