import { expect, test } from 'vitest'
import { tools } from '../src/teaching-tools'
import type { Tool } from '../src/workbench'

function conforms<Config, State, Action>(tool: Tool<Config, State, Action>, input: unknown, action: Action) {
  const config = tool.parse(input)
  const start = tool.initial(config)
  const state = tool.reduce(start, action)
  expect(state).not.toEqual(start)
  expect(tool.reduce(tool.initial(config), action)).toEqual(state)
  expect(tool.describe(state).length).toBeGreaterThan(0)
  expect(tool.restore({ version: 1, state })).toEqual(state)
  expect(tool.project(state)).toEqual(tool.project(structuredClone(state)))
  expect(() => tool.restore({ version: 2, state })).toThrow()
  expect(() => tool.restore({ version: 1, state: {} })).toThrow()
  expect(() => tool.parse({ code: 'unsupported' })).toThrow()
  expect(tool.reduce(state, { type: 'invalid' } as Action)).toBe(state)
}

const config = { order: ['read', 'set', 'signal', 'register', 'wait'], buffered: false, goal: 'predict' }

test('stepper conformance and participant order', () => {
  conforms(tools.stepper, config, { type: 'step' })
  const start = tools.stepper.initial(tools.stepper.parse(config))
  expect(tools.stepper.reduce(start, { type: 'move', index: 2, direction: -1 })).toBe(start)
  expect(tools.stepper.reduce(start, { type: 'move', index: 3, direction: -1 }).order[2]).toBe('register')
  expect(() => tools.stepper.parse({ ...config, order: ['signal', 'set', 'read', 'register', 'wait'] })).toThrow()
  expect(() => tools.stepper.parse({ ...config, goal: 'break', buffered: true })).toThrow()
})

test('response conformance and bounded drafts', () => {
  conforms(tools.response, { choices: ['yes', 'no'] }, { type: 'explain', text: 'A queued item is not a notification.' })
  const start = tools.response.initial({ choices: ['yes', 'no'] })
  expect(tools.response.reduce(start, { type: 'choose', value: 'invalid' })).toBe(start)
  expect(tools.response.reduce(start, { type: 'explain', text: 'a'.repeat(2001) })).toBe(start)
})
