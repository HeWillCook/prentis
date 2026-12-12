import { z } from 'zod'
import { responseConfig, responseFields } from '../../contracts'
import type { Tool } from '../../workbench'

const stateSchema = z.strictObject({ ...responseConfig.shape, ...responseFields })
  .refine(state => !state.choice || state.choices.includes(state.choice))
  .refine(state => state.prediction === true ? !!state.marker : state.marker === null)
const actionSchema = z.union([
  z.strictObject({ type: z.literal('predict'), marker: z.int().min(1).max(8).nullable() }),
  z.strictObject({ type: z.literal('choose'), value: z.string().max(120) }),
  z.strictObject({ type: z.literal('explain'), text: responseFields.explanation }),
])
export type ResponseState = z.infer<typeof stateSchema>
export type ResponseAction = z.infer<typeof actionSchema>
export const response = {
  parse: (input: unknown) => responseConfig.parse(input),
  initial: (config): ResponseState => ({ ...config, prediction: null, marker: null, choice: '', explanation: '' }),
  reduce(state, input): ResponseState {
    const action = actionSchema.safeParse(input).data
    if (!action) return state
    if (action.type === 'predict') return { ...state, marker: action.marker, prediction: action.marker !== null }
    if (action.type === 'explain') return { ...state, explanation: action.text }
    return state.choices.includes(action.value) ? { ...state, choice: action.value } : state
  },
  describe: state => [state.prediction === null ? 'No prediction' : state.prediction ? `Wake at step ${state.marker}` : 'Stays asleep', state.choice, state.explanation].filter(Boolean).join(' · '),
  project: ({ prediction, marker, choice, explanation }) => ({ prediction, marker, choice, explanation }),
  restore: (input: unknown) => z.strictObject({ version: z.literal(1), state: stateSchema }).parse(input).state,
} satisfies Tool<z.infer<typeof responseConfig>, ResponseState, ResponseAction>
