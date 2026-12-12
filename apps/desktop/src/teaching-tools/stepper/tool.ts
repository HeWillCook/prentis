import { z } from 'zod'
import { traceConfig, type TraceEvent } from '../../contracts'
import type { Tool } from '../../workbench'
import { inspectTrace } from './wakeup'

const actionSchema = z.union([
  z.strictObject({ type: z.enum(['step', 'back', 'reset']) }),
  z.strictObject({ type: z.literal('move'), index: z.int().min(0).max(7), direction: z.union([z.literal(1), z.literal(-1)]) }),
])
const stateSchema = z.strictObject({ ...traceConfig.shape, cursor: z.int().min(0).max(8) })
  .refine(({ cursor, ...config }) => cursor <= config.order.length && traceConfig.safeParse(config).success)
type Config = z.infer<typeof traceConfig>
export type StepperState = z.infer<typeof stateSchema>
export type StepperAction = z.infer<typeof actionSchema>
export const eventLabels = { read: 'Check queue', set: 'Add item', signal: 'Send signal', register: 'Join wait list', wait: 'Wait' }
export function actor(event: TraceEvent) {
  return event === 'set' || event === 'signal' ? 'Notifier' : 'Worker'
}
export function currentTrace(state: StepperState) {
  return inspectTrace(state.order.slice(0, state.cursor), state.buffered)
}
export const stepper = {
  parse: (input: unknown) => traceConfig.parse(input),
  initial: config => ({ ...config, cursor: 0 }),
  reduce(state, input): StepperState {
    const action = actionSchema.safeParse(input).data
    if (!action) return state
    if (action.type === 'move') {
      const order = [...state.order]
      const from = action.index
      const to = from + action.direction
      if (!order[from] || !order[to] || actor(order[from]) === actor(order[to])) return state
      ;[order[from], order[to]] = [order[to], order[from]]
      return { ...state, order, cursor: 0 }
    }
    const cursor = action.type === 'reset' ? 0 : state.cursor + (action.type === 'step' ? 1 : -1)
    return cursor >= 0 && cursor <= state.order.length ? { ...state, cursor } : state
  },
  describe: state => state.order.map((event, index) => `${index + 1}. ${actor(event)}: ${eventLabels[event]}`).join('\n'),
  project: ({ order, cursor, buffered }) => ({ order: [...order], cursor, buffered }),
  restore: (input: unknown) => z.strictObject({ version: z.literal(1), state: stateSchema }).parse(input).state,
} satisfies Tool<Config, StepperState, StepperAction>
