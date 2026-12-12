import { z } from 'zod'

export const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const revision = z.int().min(0).max(1_000_000)
const step = z.int().min(0).max(8)
const envelope = { version: z.literal(1), requestId: id }
export const eventSchema = z.enum(['read', 'register', 'wait', 'set', 'signal'])
export type TraceEvent = z.infer<typeof eventSchema>
export const orderSchema = z.array(eventSchema).min(5).max(8).refine(order => {
  const producer = order.filter(event => event === 'set' || event === 'signal')
  const observer = order.filter(event => event !== 'set' && event !== 'signal')
  return producer.join() === 'set,signal' && observer.at(-1) === 'wait'
    && observer.filter(event => event === 'register').length === 1
    && observer.filter(event => event === 'wait').length === 1
})
export const traceConfig = z.strictObject({
  order: orderSchema, buffered: z.boolean(), goal: z.enum(['predict', 'break', 'repair']),
}).refine(({ goal, order, buffered }) => goal !== 'break' || (!buffered && order.indexOf('register') > order.lastIndexOf('read')))
export const responseConfig = z.strictObject({
  choices: z.array(z.string().min(1).max(120)).min(2).max(8).refine(choices => new Set(choices).size === choices.length),
})
export const responseFields = {
  prediction: z.boolean().nullable(), marker: step.nullable(),
  choice: z.string().max(120), explanation: z.string().max(2000),
}
const open = { ...envelope, type: z.literal('open'), activityId: id, competencyId: id, checkpoints: z.array(step).max(8) }
export const unsupportedTool = z.object({ ...envelope, type: open.type, tool: id })
  .refine(({ tool }) => tool !== 'stepper' && tool !== 'response')
export const assessment = z.strictObject({
  ...envelope, type: z.literal('assess'), attemptId: id, competencyId: id,
  finding: z.enum(['inspect-wait-list', 'construct-counterexample', 'clarify', 'reflect']),
  rationale: z.string().min(1).max(1000), nextPrompt: z.string().min(1).max(500),
})
export const teacherCommand = z.union([
  z.strictObject({ ...open, tool: z.literal('stepper'), config: traceConfig })
    .refine(({ checkpoints, config }) => checkpoints.every(index => index <= config.order.length)),
  z.strictObject({ ...open, tool: z.literal('response'), config: responseConfig }),
  z.strictObject({
    ...envelope, type: z.literal('change'), activityId: id, baseRevision: revision,
    operations: z.array(z.strictObject({ type: z.literal('buffer'), enabled: z.boolean() })).length(1),
  }),
  assessment,
])
export const checkpointSchema = z.strictObject({
  ...envelope, type: z.literal('checkpoint'), activityId: id, attemptId: id, revision,
  kind: z.enum(['answer', 'hint', 'solution']), response: z.strictObject(responseFields),
  stateDelta: z.strictObject({ order: orderSchema, cursor: step, buffered: z.boolean() }),
  hintsUsed: z.int().min(0).max(1000), solutionSeen: z.boolean(),
}).refine(({ stateDelta, response }) => stateDelta.cursor <= stateDelta.order.length
  && (response.marker === null || (response.marker > 0 && response.marker <= stateDelta.order.length)))
export type TeacherCommand = z.infer<typeof teacherCommand>
export type Assessment = z.infer<typeof assessment>
export type Checkpoint = z.infer<typeof checkpointSchema>
